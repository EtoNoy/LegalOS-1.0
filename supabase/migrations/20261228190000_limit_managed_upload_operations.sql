-- Restrict object replacement to upload operations only. This prevents Storage
-- move/copy and unrelated update APIs from mutating a pending legal document.

do $$
begin
  if to_regprocedure('storage.allow_any_operation(text[])') is null then
    raise exception 'Supabase Storage operation-aware RLS helpers are required';
  end if;
end;
$$;

drop policy if exists "Firm members can replace private legal documents" on storage.objects;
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
  and public.can_write_document_storage_object(storage.objects.name)
  and storage.allow_any_operation(array[
    'storage.object.upload',
    'storage.object.upload_update'
  ])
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
  and public.can_write_document_storage_object(storage.objects.name)
  and storage.allow_any_operation(array[
    'storage.object.upload',
    'storage.object.upload_update'
  ])
);

comment on policy "Firm members can replace private legal documents" on storage.objects is
  'Allows only the initiating uploader to continue an uploading version through standard upload/upsert or explicit object update operations; excludes move, copy and signed-upload operations.';
