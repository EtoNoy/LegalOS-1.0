-- Matter-level ethical walls for confidential legal files.
-- Existing matters remain firm-visible until an owner explicitly restricts them.

alter table public.matters
  add column if not exists is_restricted boolean not null default false;

create table if not exists public.matter_access_grants (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint matter_access_grants_unique unique (matter_id, user_id),
  constraint matter_access_grants_matter_firm_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);

create index if not exists matter_access_grants_user_firm_idx
  on public.matter_access_grants (firm_id, user_id, matter_id);

alter table public.matter_access_grants enable row level security;
revoke all on public.matter_access_grants from anon, authenticated;
grant select on public.matter_access_grants to authenticated;

drop policy if exists "Matter access grants visible to firm members" on public.matter_access_grants;
create policy "Matter access grants visible to firm members"
on public.matter_access_grants for select to authenticated
using (
  public.is_firm_member(firm_id)
  and (
    public.has_firm_role(firm_id, array['owner']::public.firm_role[])
    or user_id = auth.uid()
    or public.can_access_matter(matter_id)
  )
);

create or replace function public.can_access_matter(_matter_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matters m
    where m.id = _matter_id
      and public.is_firm_member(m.firm_id)
      and (
        not m.is_restricted
        or public.has_firm_role(m.firm_id, array['owner']::public.firm_role[])
        or exists (
          select 1 from public.matter_access_grants g
          where g.matter_id = m.id
            and g.firm_id = m.firm_id
            and g.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.can_access_document(_document_id uuid, _firm_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.documents d
    where d.id = _document_id
      and d.firm_id = _firm_id
      and public.is_firm_member(d.firm_id)
      and (d.matter_id is null or public.can_access_matter(d.matter_id))
  );
$$;

revoke all on function public.can_access_matter(uuid) from public, anon;
revoke all on function public.can_access_document(uuid, uuid) from public, anon;
grant execute on function public.can_access_matter(uuid) to authenticated;
grant execute on function public.can_access_document(uuid, uuid) to authenticated;

-- Restrictive policies are layered over existing firm membership policies.
-- They narrow access without replacing the existing CRUD authorization rules.
drop policy if exists "Matter ethical wall" on public.matters;
create policy "Matter ethical wall"
on public.matters as restrictive for all to authenticated
using (public.can_access_matter(id))
with check (public.is_firm_member(firm_id));

drop policy if exists "Document ethical wall" on public.documents;
create policy "Document ethical wall"
on public.documents as restrictive for all to authenticated
using (public.can_access_document(id, firm_id))
with check (
  public.is_firm_member(firm_id)
  and (matter_id is null or public.can_access_matter(matter_id))
);

drop policy if exists "Document version ethical wall" on public.document_versions;
create policy "Document version ethical wall"
on public.document_versions as restrictive for all to authenticated
using (public.can_access_document(document_id, firm_id))
with check (public.can_access_document(document_id, firm_id));

drop policy if exists "Document activity ethical wall" on public.document_activity;
create policy "Document activity ethical wall"
on public.document_activity as restrictive for all to authenticated
using (public.can_access_document(document_id, firm_id))
with check (public.can_access_document(document_id, firm_id));

drop policy if exists "Private legal storage ethical wall" on storage.objects;
create policy "Private legal storage ethical wall"
on storage.objects as restrictive for all to authenticated
using (
  bucket_id <> 'legal-documents'
  or exists (
    select 1 from public.document_versions v
    where v.storage_path = storage.objects.name
      and public.can_access_document(v.document_id, v.firm_id)
  )
)
with check (
  bucket_id <> 'legal-documents'
  or exists (
    select 1 from public.document_versions v
    where v.storage_path = storage.objects.name
      and public.can_access_document(v.document_id, v.firm_id)
  )
);

create table if not exists public.matter_access_activity (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('matter_restricted','matter_unrestricted','access_grants_changed')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);
create index if not exists matter_access_activity_history_idx
  on public.matter_access_activity (firm_id, matter_id, created_at desc);
alter table public.matter_access_activity enable row level security;
revoke all on public.matter_access_activity from anon, authenticated;
grant select on public.matter_access_activity to authenticated;
create policy "Matter access activity visible to authorised members"
on public.matter_access_activity for select to authenticated
using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

create or replace function public.set_matter_access(
  _firm_id uuid,
  _matter_id uuid,
  _restricted boolean,
  _user_ids uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  previous_restricted boolean;
  selected_count integer;
begin
  if not public.has_firm_role(_firm_id, array['owner']::public.firm_role[]) then
    raise exception 'Only active firm owners can change matter access.';
  end if;

  select is_restricted into previous_restricted
  from public.matters
  where id = _matter_id and firm_id = _firm_id
  for update;
  if not found then raise exception 'Matter not found in this firm.'; end if;

  if _restricted then
    if coalesce(array_length(_user_ids, 1), 0) = 0 then
      raise exception 'Choose at least one authorised team member before restricting this matter.';
    end if;
    select count(distinct user_id) into selected_count
    from public.firm_memberships
    where firm_id = _firm_id
      and status = 'active'
      and user_id = any(_user_ids);
    if selected_count <> (select count(distinct x) from unnest(_user_ids) as x) then
      raise exception 'Every authorised person must be an active member of this firm.';
    end if;
  end if;

  update public.matters set is_restricted = _restricted
  where id = _matter_id and firm_id = _firm_id;

  delete from public.matter_access_grants
  where matter_id = _matter_id and firm_id = _firm_id;

  if _restricted then
    insert into public.matter_access_grants (firm_id, matter_id, user_id, granted_by)
    select _firm_id, _matter_id, distinct_users.user_id, auth.uid()
    from (select distinct unnest(_user_ids) as user_id) distinct_users;
  end if;

  insert into public.matter_access_activity (firm_id, matter_id, actor_id, action, details)
  values (
    _firm_id, _matter_id, auth.uid(),
    case when previous_restricted is distinct from _restricted
      then case when _restricted then 'matter_restricted' else 'matter_unrestricted' end
      else 'access_grants_changed' end,
    jsonb_build_object(
      'restricted', _restricted,
      'authorised_user_ids', case when _restricted then to_jsonb(_user_ids) else '[]'::jsonb end
    )
  );
end;
$$;

revoke execute on function public.set_matter_access(uuid, uuid, boolean, uuid[]) from public, anon;
grant execute on function public.set_matter_access(uuid, uuid, boolean, uuid[]) to authenticated;

comment on column public.matters.is_restricted is 'When true, only explicitly granted active members and firm owners can access the matter and its documents.';
comment on table public.matter_access_grants is 'Explicit user grants for matters protected by an ethical wall.';
comment on table public.matter_access_activity is 'Owner-managed matter restriction and access-grant history.';
