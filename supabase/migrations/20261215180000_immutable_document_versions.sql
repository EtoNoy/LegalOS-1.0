-- Immutable document version records. Existing stored files become version 1.
alter table public.documents
  add constraint documents_id_firm_unique unique (id, firm_id);

create table if not exists public.document_versions (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  document_id uuid not null,
  version_number integer not null check (version_number > 0),
  storage_path text not null unique,
  original_filename text not null,
  mime_type text,
  file_size bigint check (file_size is null or file_size >= 0),
  uploaded_by uuid not null references auth.users(id),
  uploaded_at timestamptz not null default now(),
  version_note text,
  status text not null default 'available' check (status in ('uploading','available','failed')),
  constraint document_versions_document_version_unique unique (document_id, version_number),
  constraint document_versions_document_firm_fk foreign key (document_id, firm_id)
    references public.documents(id, firm_id) on delete cascade
);

create index if not exists document_versions_document_history_idx
  on public.document_versions (firm_id, document_id, version_number desc);

alter table public.documents
  add column if not exists current_version_id uuid;

-- Preserve existing private objects as their first immutable version.
insert into public.document_versions (
  firm_id, document_id, version_number, storage_path, original_filename,
  mime_type, file_size, uploaded_by, uploaded_at, status
)
select d.firm_id, d.id, 1, d.storage_path, d.name,
       d.mime_type, d.file_size, coalesce(u.id, fm.user_id),
       d.created_at, 'available'
from public.documents d
left join auth.users u on u.id = d.created_by
join lateral (
  select user_id from public.firm_memberships
  where firm_id = d.firm_id
  order by (status = 'active') desc, created_at asc limit 1
) fm on true
where d.storage_path is not null
  and not exists (
    select 1 from public.document_versions v
    where v.document_id = d.id and v.version_number = 1
  );

update public.documents d
set current_version_id = v.id
from public.document_versions v
where v.document_id = d.id
  and v.version_number = 1
  and d.current_version_id is null;

-- Composite uniqueness supports the firm-scoped current-version foreign key.
create unique index if not exists document_versions_id_firm_unique
  on public.document_versions (id, firm_id);

alter table public.documents
  add constraint documents_current_version_firm_fk
  foreign key (current_version_id, firm_id)
  references public.document_versions(id, firm_id)
  deferrable initially deferred;

alter table public.document_versions enable row level security;

create policy "Firm members can read document versions"
on public.document_versions for select to authenticated
using (public.is_firm_member(firm_id));

create policy "Firm members can create document versions"
on public.document_versions for insert to authenticated
with check (
  public.is_firm_member(firm_id)
  and uploaded_by = auth.uid()
  and status = 'uploading'
  and exists (
    select 1 from public.documents d
    where d.id = document_id and d.firm_id = firm_id
  )
);

-- Only the uploader can move an in-flight upload to available or failed.
create policy "Uploaders can finish document versions"
on public.document_versions for update to authenticated
using (public.is_firm_member(firm_id) and uploaded_by = auth.uid() and status = 'uploading')
with check (
  public.is_firm_member(firm_id)
  and uploaded_by = auth.uid()
  and status in ('available','failed')
);

-- Version identity and file metadata cannot be rewritten after creation.
create or replace function public.prevent_document_version_rewrite()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.id is distinct from new.id
    or old.firm_id is distinct from new.firm_id
    or old.document_id is distinct from new.document_id
    or old.version_number is distinct from new.version_number
    or old.storage_path is distinct from new.storage_path
    or old.original_filename is distinct from new.original_filename
    or old.mime_type is distinct from new.mime_type
    or old.file_size is distinct from new.file_size
    or old.uploaded_by is distinct from new.uploaded_by
    or old.uploaded_at is distinct from new.uploaded_at
    or old.version_note is distinct from new.version_note then
    raise exception 'Document versions are immutable.';
  end if;
  if old.status = 'uploading' and new.status in ('available','failed')
    and old.storage_cleaned_at is not distinct from new.storage_cleaned_at then
    return new;
  end if;
  if old.status = 'failed' and new.status = 'failed'
    and old.storage_cleaned_at is null and new.storage_cleaned_at is not null then
    return new;
  end if;
  raise exception 'Document versions are immutable.';
end;
$$;

drop trigger if exists document_versions_immutable_update on public.document_versions;
create trigger document_versions_immutable_update
before update on public.document_versions
for each row execute function public.prevent_document_version_rewrite();

create or replace function public.create_document_version(
  _firm_id uuid,
  _document_id uuid,
  _filename text,
  _mime_type text,
  _file_size bigint,
  _version_note text default null
)
returns public.document_versions
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.documents%rowtype;
  next_number integer;
  new_version public.document_versions%rowtype;
  clean_name text;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if _file_size is null or _file_size <= 0 or _file_size > 52428800 then
    raise exception 'File size must be between 1 byte and 50 MiB.';
  end if;
  select * into target from public.documents
    where id = _document_id and firm_id = _firm_id
    for update;
  if not found then raise exception 'Document not found in this firm.'; end if;
  clean_name := regexp_replace(normalize(_filename, NFKC), '[[:cntrl:]]', '_', 'g');
  clean_name := replace(replace(clean_name, '/', '_'), chr(92), '_');
  clean_name := regexp_replace(clean_name, '\.\.+', '.', 'g');
  if clean_name = '' then raise exception 'A valid filename is required.'; end if;
  select coalesce(max(version_number), 0) + 1 into next_number
    from public.document_versions where document_id = _document_id;
  insert into public.document_versions (
    firm_id, document_id, version_number, storage_path, original_filename,
    mime_type, file_size, uploaded_by, version_note, status
  ) values (
    _firm_id, _document_id, next_number,
    _firm_id::text || '/' || _document_id::text || '/' || gen_random_uuid()::text || '/' || clean_name,
    clean_name, _mime_type, _file_size, auth.uid(), nullif(btrim(_version_note), ''), 'uploading'
  ) returning * into new_version;
  return new_version;
end;
$$;

create or replace function public.finalize_document_version(_firm_id uuid, _version_id uuid)
returns public.document_versions
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.document_versions%rowtype;
begin
  select * into v from public.document_versions
    where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid()
    for update;
  if not found or v.status <> 'uploading' then
    raise exception 'This document upload is no longer pending.';
  end if;
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'legal-documents' and name = v.storage_path
  ) then
    raise exception 'The uploaded file is not present in private storage.';
  end if;
  update public.document_versions set status = 'available' where id = v.id returning * into v;
  update public.documents set
    current_version_id = v.id,
    storage_path = v.storage_path,
    file_size = v.file_size,
    mime_type = v.mime_type,
    status = case when status = 'upload_failed' then 'received' else status end,
    updated_at = now()
  where id = v.document_id and firm_id = _firm_id;
  return v;
end;
$$;

create or replace function public.fail_document_version(_firm_id uuid, _version_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  update public.document_versions set status = 'failed'
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'uploading';
end;
$$;

-- Replace the original document-only object rules with version-aware paths.
drop policy if exists "Firm members can read private legal documents" on storage.objects;
drop policy if exists "Firm members can upload private legal documents" on storage.objects;
drop policy if exists "Firm members can replace private legal documents" on storage.objects;
drop policy if exists "Firm members can delete private legal documents" on storage.objects;

create policy "Firm members can read private legal document versions"
on storage.objects for select to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1 from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.firm_id::text = (storage.foldername(name))[1]
      and v.document_id::text = (storage.foldername(name))[2]
      and v.status = 'available'
      and public.is_firm_member(v.firm_id)
  )
);

create policy "Firm members can upload private legal document versions"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'legal-documents'
  and exists (
    select 1 from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.firm_id::text = (storage.foldername(name))[1]
      and v.document_id::text = (storage.foldername(name))[2]
      and v.status = 'uploading'
      and v.uploaded_by = auth.uid()
      and public.is_firm_member(v.firm_id)
  )
);

create policy "Firm members can delete failed private legal document versions"
on storage.objects for delete to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1 from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.status = 'failed'
      and v.uploaded_by = auth.uid()
      and public.is_firm_member(v.firm_id)
  )
);

comment on table public.document_versions is 'Immutable, firm-scoped revisions of logical legal document records.';
comment on column public.documents.current_version_id is 'The latest successfully uploaded immutable document version.';

-- Mutations must go through the validating, atomic RPCs above.
revoke insert, update, delete on public.document_versions from anon, authenticated;

create or replace function public.validate_document_current_version()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.current_version_id is null then return new; end if;
  if not exists (
    select 1 from public.document_versions v
    where v.id = new.current_version_id
      and v.document_id = new.id
      and v.firm_id = new.firm_id
      and v.status = 'available'
  ) then
    raise exception 'The current version must be an available version of this document.';
  end if;
  return new;
end;
$$;

drop trigger if exists documents_validate_current_version on public.documents;
create trigger documents_validate_current_version
before insert or update of current_version_id, firm_id
on public.documents for each row
execute function public.validate_document_current_version();


create or replace function public.mark_failed_document_version_cleaned(_firm_id uuid, _version_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  update public.document_versions
  set storage_cleaned_at = now()
  where id = _version_id
    and firm_id = _firm_id
    and uploaded_by = auth.uid()
    and status = 'failed'
    and storage_cleaned_at is null;
  get diagnostics deleted_count = row_count;
  return deleted_count = 1;
end;
$$;

revoke execute on function public.mark_failed_document_version_cleaned(uuid, uuid) from public, anon;
grant execute on function public.mark_failed_document_version_cleaned(uuid, uuid) to authenticated;
