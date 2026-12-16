-- A slower earlier upload must never replace a newer version that has
-- already become current. The document row lock serializes finalisation.
create or replace function public.finalize_document_version(_firm_id uuid, _version_id uuid)
returns public.document_versions
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.document_versions%rowtype;
  target public.documents%rowtype;
begin
  -- Preserve the established document -> matter -> version lock order.
  select * into v from public.document_versions
    where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid();
  if not found or v.status <> 'uploading' then
    raise exception 'This document upload is no longer pending.';
  end if;

  select * into target from public.documents
    where id = v.document_id and firm_id = _firm_id
    for update;
  if not found then raise exception 'Document not found in this firm.'; end if;

  if target.matter_id is not null then
    perform 1 from public.matters
    where id = target.matter_id and firm_id = _firm_id
    for share;
    if not found then raise exception 'Matter not found in this firm.'; end if;
  end if;

  select * into v from public.document_versions
    where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid()
    for update;
  if not found or v.status <> 'uploading' then
    raise exception 'This document upload is no longer pending.';
  end if;
  if not public.is_firm_member(_firm_id)
    or not public.can_access_document(v.document_id, _firm_id) then
    raise exception 'Document access is restricted or your firm membership is no longer active.';
  end if;
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'legal-documents' and name = v.storage_path
  ) then
    raise exception 'The uploaded file is not present in private storage.';
  end if;

  -- A later-created version may have finished first while this upload was
  -- still transferring. Never let this stale completion demote that version.
  if target.current_version_id is not null and exists (
    select 1 from public.document_versions current_version
    where current_version.id = target.current_version_id
      and current_version.document_id = target.id
      and current_version.version_number > v.version_number
  ) then
    raise exception 'A newer document version has already been finalised. This upload cannot replace it.';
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

revoke execute on function public.finalize_document_version(uuid, uuid) from public, anon;
grant execute on function public.finalize_document_version(uuid, uuid) to authenticated;
