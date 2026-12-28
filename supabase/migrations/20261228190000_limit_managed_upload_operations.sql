-- Signed upload URLs are bearer capabilities: their upload step bypasses RLS.
-- Restrict managed document creation to the standard SDK upload and authenticated
-- TUS endpoints used by LegalOS. Do not permit storage.object.sign_upload_url.

do $$
begin
  if to_regprocedure('storage.allow_any_operation(text[])') is null then
    raise exception 'Supabase Storage operation-aware RLS helpers are required';
  end if;
end;
$$;

drop policy if exists "Firm members can upload private legal documents" on storage.objects;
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
  and public.can_write_document_storage_object(storage.objects.name)
  and storage.allow_any_operation(array[
    'storage.object.upload',
    'storage.tus.upload.create',
    'storage.tus.upload.part'
  ])
);

comment on policy "Firm members can upload private legal documents" on storage.objects is
  'Allows only standard SDK and authenticated TUS uploads for pending versions. Signed upload URL creation is denied because subsequent bearer-token uploads bypass RLS.';
