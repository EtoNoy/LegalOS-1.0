-- Allow documents to be filed directly under a client, independently of a matter.
alter table public.documents add column client_id uuid;

update public.documents d
set client_id = m.client_id
from public.matters m
where d.matter_id = m.id
  and d.firm_id = m.firm_id
  and d.client_id is null;

alter table public.documents
  add constraint documents_client_id_firm_id_fkey
  foreign key (client_id, firm_id)
  references public.clients (id, firm_id);

create index documents_firm_client_idx
  on public.documents (firm_id, client_id)
  where client_id is not null;

create or replace function public.enforce_document_client_matter_match()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  matter_client_id uuid;
begin
  if new.matter_id is not null then
    select m.client_id into matter_client_id
    from public.matters m
    where m.id = new.matter_id and m.firm_id = new.firm_id;
    if not found then raise exception 'The selected matter does not belong to this firm.'; end if;
    if new.client_id is null then
      new.client_id := matter_client_id;
    elsif matter_client_id is distinct from new.client_id then
      raise exception 'The selected matter must belong to the selected client.';
    end if;
  end if;
  return new;
end;
$$;

create trigger documents_enforce_client_matter_match
before insert or update of client_id, matter_id, firm_id on public.documents
for each row execute function public.enforce_document_client_matter_match();

comment on column public.documents.client_id is 'Direct client filing relationship; may be set without a matter.';
