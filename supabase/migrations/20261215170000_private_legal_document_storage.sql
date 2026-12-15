-- Private object storage for LegalOS documents.
-- Object names are deterministic: <firm UUID>/<document UUID>/<safe filename>.
-- The document row is created first and records the exact storage_path before upload.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'legal-documents',
  'legal-documents',
  false,
  52428800,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/rtf',
    'text/rtf',
    'text/plain',
    'text/csv',
    'message/rfc822',
    'image/jpeg',
    'image/png',
    'image/tiff',
    'image/webp'
  ]::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- A member can only read an object while the referenced document still exists,
-- belongs to an active firm they belong to, and points at this exact object path.
create policy "Firm members can read private legal documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.documents d
    where d.id::text = (storage.foldername(name))[2]
      and d.firm_id::text = (storage.foldername(name))[1]
      and d.storage_path = storage.objects.name
      and public.is_firm_member(d.firm_id)
  )
);

create policy "Firm members can upload private legal documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.documents d
    where d.id::text = (storage.foldername(name))[2]
      and d.firm_id::text = (storage.foldername(name))[1]
      and d.storage_path = storage.objects.name
      and public.is_firm_member(d.firm_id)
  )
);

create policy "Firm members can replace private legal documents"
on storage.objects for update to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.documents d
    where d.id::text = (storage.foldername(name))[2]
      and d.firm_id::text = (storage.foldername(name))[1]
      and d.storage_path = storage.objects.name
      and public.is_firm_member(d.firm_id)
  )
)
with check (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.documents d
    where d.id::text = (storage.foldername(name))[2]
      and d.firm_id::text = (storage.foldername(name))[1]
      and d.storage_path = storage.objects.name
      and public.is_firm_member(d.firm_id)
  )
);

create policy "Firm members can delete private legal documents"
on storage.objects for delete to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.documents d
    where d.id::text = (storage.foldername(name))[2]
      and d.firm_id::text = (storage.foldername(name))[1]
      and d.storage_path = storage.objects.name
      and public.is_firm_member(d.firm_id)
  )
);

-- Folder deletion was deliberately restricted to empty folders in the server
-- function; this policy lets that guarded operation reach the database.
create policy "Firm members can delete document folders"
on public.document_folders for delete to authenticated
using (public.is_firm_member(firm_id));

alter table public.documents
  add column if not exists file_size bigint,
  add column if not exists mime_type text;

alter table public.documents
  add constraint documents_file_size_nonnegative_check
  check (file_size is null or file_size >= 0);

comment on bucket is 'Private firm-scoped storage for legal documents; never expose objects through public URLs.';
comment on column public.documents.storage_path is 'Exact private storage.objects path; access is mediated by firm membership policies.';
comment on column public.documents.file_size is 'Uploaded object size in bytes, populated after a successful upload.';
comment on column public.documents.mime_type is 'Validated MIME type of the uploaded document.';
