-- Align object-level storage access with immutable document versions.
-- The logical documents.storage_path column points only to the current version;
-- each revision has its own path in document_versions. Policies must therefore
-- authorise against the version row, not the mutable current-version pointer.

drop policy if exists "Firm members can read private legal documents" on storage.objects;
drop policy if exists "Firm members can upload private legal documents" on storage.objects;
drop policy if exists "Firm members can replace private legal documents" on storage.objects;
drop policy if exists "Firm members can delete private legal documents" on storage.objects;

-- Only available versions can be read. This includes historical versions, while
-- can_access_document preserves firm membership and matter-level ethical walls.
create policy "Firm members can read private legal documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.firm_id::text = (storage.foldername(name))[1]
      and v.status = 'available'
      and public.can_access_document(v.document_id, v.firm_id)
  )
);

-- A file can only be created at the unique path reserved by its pending version,
-- by the member who initiated that version and while they retain matter access.
create policy "Firm members can upload private legal documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.firm_id::text = (storage.foldername(name))[1]
      and v.status = 'uploading'
      and v.uploaded_by = auth.uid()
      and public.can_access_document(v.document_id, v.firm_id)
  )
);

-- Resumable uploads may update the in-flight object. Do not allow replacing
-- an available version or writing to another member's pending upload.
create policy "Firm members can replace private legal documents"
on storage.objects for update to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.firm_id::text = (storage.foldername(name))[1]
      and v.status = 'uploading'
      and v.uploaded_by = auth.uid()
      and public.can_access_document(v.document_id, v.firm_id)
  )
)
with check (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.firm_id::text = (storage.foldername(name))[1]
      and v.status = 'uploading'
      and v.uploaded_by = auth.uid()
      and public.can_access_document(v.document_id, v.firm_id)
  )
);

-- Cleanup is limited to the uploader's own failed version. The application also
-- records cleanup through its guarded RPC; this policy is the storage boundary.
create policy "Firm members can delete private legal documents"
on storage.objects for delete to authenticated
using (
  bucket_id = 'legal-documents'
  and exists (
    select 1
    from public.document_versions v
    where v.storage_path = storage.objects.name
      and v.firm_id::text = (storage.foldername(name))[1]
      and v.status = 'failed'
      and v.uploaded_by = auth.uid()
      and v.storage_cleaned_at is null
      and public.can_access_document(v.document_id, v.firm_id)
  )
);

comment on policy "Firm members can read private legal documents" on storage.objects is
  'Allows active firm members with matter access to read any available immutable document version.';
comment on policy "Firm members can upload private legal documents" on storage.objects is
  'Allows only the initiating uploader to create the object reserved by their pending document version.';
comment on policy "Firm members can replace private legal documents" on storage.objects is
  'Allows only the initiating uploader to continue their pending document version upload.';
comment on policy "Firm members can delete private legal documents" on storage.objects is
  'Allows only the initiating uploader to remove an eligible failed document version.';
