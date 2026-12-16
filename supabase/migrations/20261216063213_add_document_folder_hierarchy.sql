-- Persistent, firm-scoped document folders, separate from document categories.
create table public.document_folders (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  parent_id uuid null,
  name text not null check (char_length(trim(name)) between 1 and 120),
  scope text not null default 'firm' check (scope in ('firm','client','matter')),
  client_id uuid null,
  matter_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_folders_id_firm_unique unique (id, firm_id),
  constraint document_folders_parent_firm_fkey foreign key (parent_id, firm_id)
    references public.document_folders(id, firm_id) on delete restrict,
  constraint document_folders_client_firm_fkey foreign key (client_id, firm_id)
    references public.clients(id, firm_id),
  constraint document_folders_matter_firm_fkey foreign key (matter_id, firm_id)
    references public.matters(id, firm_id),
  constraint document_folders_scope_owner_check check (
    (scope = 'firm' and client_id is null and matter_id is null) or
    (scope = 'client' and client_id is not null and matter_id is null) or
    (scope = 'matter' and matter_id is not null)
  )
);

create unique index document_folders_sibling_name_unique
  on public.document_folders (
    firm_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
    scope, coalesce(client_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(matter_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(name))
  );

create index document_folders_firm_scope_idx on public.document_folders(firm_id, scope, client_id, matter_id);
alter table public.document_folders enable row level security;

create policy "Firm members can read document folders"
  on public.document_folders for select to authenticated
  using (public.is_firm_member(firm_id));

create policy "Firm members can create document folders"
  on public.document_folders for insert to authenticated
  with check (public.is_firm_member(firm_id));

create policy "Firm members can update document folders"
  on public.document_folders for update to authenticated
  using (public.is_firm_member(firm_id))
  with check (public.is_firm_member(firm_id));

create or replace function public.enforce_document_folder_scope()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  parent_folder public.document_folders%rowtype;
  matter_client_id uuid;
  has_cycle boolean := false;
begin
  if new.scope = 'matter' then
    select client_id into matter_client_id from public.matters
    where id = new.matter_id and firm_id = new.firm_id;
    if not found then raise exception 'The selected matter does not belong to this firm.'; end if;
    if new.client_id is not null and new.client_id is distinct from matter_client_id then
      raise exception 'The matter folder client must match the matter client.';
    end if;
    new.client_id := matter_client_id;
  end if;
  if new.parent_id is not null and new.id is not null then
    with recursive folder_ancestors(id, parent_id) as (
      select id, parent_id from public.document_folders
      where id = new.parent_id and firm_id = new.firm_id
      union all
      select folder.id, folder.parent_id
      from public.document_folders folder
      join folder_ancestors ancestor on folder.id = ancestor.parent_id
      where folder.firm_id = new.firm_id
    )
    select exists(select 1 from folder_ancestors where id = new.id) into has_cycle;
    if has_cycle then raise exception 'A folder cannot be nested inside itself or one of its descendants.'; end if;
  end if;
  if new.parent_id is not null then
    select * into parent_folder from public.document_folders
    where id = new.parent_id and firm_id = new.firm_id;
    if not found then raise exception 'Choose a parent folder belonging to this firm.'; end if;
    if parent_folder.scope is distinct from new.scope
      or parent_folder.client_id is distinct from new.client_id
      or parent_folder.matter_id is distinct from new.matter_id then
      raise exception 'A folder can only be nested under a folder with the same filing destination.';
    end if;
  end if;
  new.name := trim(new.name);
  new.updated_at := now();
  return new;
end;
$$;

create trigger document_folders_enforce_scope
before insert or update of parent_id, name, scope, client_id, matter_id, firm_id
on public.document_folders for each row
execute function public.enforce_document_folder_scope();

alter table public.documents add column folder_id uuid null;
alter table public.documents add constraint documents_folder_id_firm_id_fkey
  foreign key (folder_id, firm_id) references public.document_folders(id, firm_id);
create index documents_firm_folder_idx on public.documents(firm_id, folder_id) where folder_id is not null;

create or replace function public.enforce_document_folder_destination()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  target public.document_folders%rowtype;
begin
  if new.folder_id is null then return new; end if;
  select * into target from public.document_folders
  where id = new.folder_id and firm_id = new.firm_id;
  if not found then raise exception 'Choose a folder belonging to this firm.'; end if;
  if target.scope = 'client' and target.client_id is distinct from new.client_id then
    raise exception 'The selected folder belongs to a different client.';
  end if;
  if target.scope = 'matter' and target.matter_id is distinct from new.matter_id then
    raise exception 'The selected folder belongs to a different matter.';
  end if;
  if target.scope = 'firm' and (new.client_id is not null or new.matter_id is not null) then
    raise exception 'Firm folders can only contain general firm documents.';
  end if;
  return new;
end;
$$;

create trigger documents_enforce_folder_destination
before insert or update of folder_id, client_id, matter_id, firm_id
on public.documents for each row
execute function public.enforce_document_folder_destination();

-- Seed an initial firm-level folder structure. Categories remain independent metadata.
insert into public.document_folders (firm_id, name, scope)
select f.id, folder.name, 'firm'
from public.firms f
cross join (values
  ('Correspondence'), ('Court documents'), ('Drafts'), ('Evidence'),
  ('Financial'), ('Identification'), ('Other')
) as folder(name)
on conflict do nothing;

update public.documents d
set folder_id = f.id
from public.document_folders f
where f.firm_id = d.firm_id and f.scope = 'firm'
  and f.name = case
    when lower(coalesce(d.category,'')) = 'correspondence' then 'Correspondence'
    when lower(coalesce(d.category,'')) = 'court documents' then 'Court documents'
    when lower(coalesce(d.category,'')) = 'drafts' then 'Drafts'
    when lower(coalesce(d.category,'')) = 'evidence' then 'Evidence'
    when lower(coalesce(d.category,'')) = 'financial' then 'Financial'
    when lower(coalesce(d.category,'')) = 'identification' then 'Identification'
    else 'Other' end
  and d.client_id is null and d.matter_id is null;


-- Keep the starter folder set available for firms created after this migration.
create or replace function public.seed_firm_document_folders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.document_folders (firm_id, name, scope)
  values
    (new.id, 'Correspondence', 'firm'),
    (new.id, 'Court documents', 'firm'),
    (new.id, 'Drafts', 'firm'),
    (new.id, 'Evidence', 'firm'),
    (new.id, 'Financial', 'firm'),
    (new.id, 'Identification', 'firm'),
    (new.id, 'Other', 'firm')
  on conflict do nothing;
  return new;
end;
$$;

create trigger firms_seed_document_folders
after insert on public.firms
for each row execute function public.seed_firm_document_folders();

comment on table public.document_folders is 'Persistent hierarchical filing folders; distinct from document category metadata.';
comment on column public.documents.folder_id is 'Optional persistent filing folder; category remains independent metadata.';
