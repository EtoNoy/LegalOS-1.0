-- Serialize document-version mutations with owner changes to matter access.
-- SECURITY DEFINER functions bypass ordinary table RLS. They must re-check access
-- and hold a shared lock on the matter while finalising a version. set_matter_access
-- takes FOR UPDATE on the same matter row, so the two operations cannot race.
 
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

  select * into target from public.documents
    where id = _document_id and firm_id = _firm_id
    for update;
  if not found then raise exception 'Document not found in this firm.'; end if;

  if target.matter_id is not null then
    perform 1 from public.matters
    where id = target.matter_id and firm_id = _firm_id
    for share;
    if not found then raise exception 'Matter not found in this firm.'; end if;
  end if;

  if not public.can_access_document(_document_id, _firm_id) then
    raise exception 'You do not have access to this matter document.';
  end if;
  if _file_size is null or _file_size <= 0 or _file_size > 52428800 then
    raise exception 'File size must be between 1 byte and 50 MiB.';
  end if;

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
  target public.documents%rowtype;
begin
  -- Read first, then acquire locks in the same document -> matter -> version
  -- order used by version creation. Re-read after waiting to catch state changes.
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
declare
  v public.document_versions%rowtype;
  target public.documents%rowtype;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  select * into v from public.document_versions
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'uploading';
  if not found then return; end if;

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
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'uploading'
  for update;
  if not found then return; end if;
  if not public.can_access_document(v.document_id, _firm_id) then
    raise exception 'You no longer have access to this matter document.';
  end if;
  update public.document_versions set status = 'failed' where id = v.id;
end;
$$;

create or replace function public.mark_failed_document_version_cleaned(_firm_id uuid, _version_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.document_versions%rowtype;
  target public.documents%rowtype;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  select * into v from public.document_versions
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'failed'
    and storage_cleaned_at is null;
  if not found then return false; end if;

  select * into target from public.documents
    where id = v.document_id and firm_id = _firm_id
    for update;
  if not found then return false; end if;

  if target.matter_id is not null then
    perform 1 from public.matters
    where id = target.matter_id and firm_id = _firm_id
    for share;
    if not found then return false; end if;
  end if;

  select * into v from public.document_versions
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'failed'
    and storage_cleaned_at is null
  for update;
  if not found or not public.can_access_document(v.document_id, _firm_id) then
    return false;
  end if;

  update public.document_versions set storage_cleaned_at = now() where id = v.id;
  return true;
end;
$$;

revoke execute on function public.create_document_version(uuid, uuid, text, text, bigint, text) from public, anon;
revoke execute on function public.finalize_document_version(uuid, uuid) from public, anon;
revoke execute on function public.fail_document_version(uuid, uuid) from public, anon;
revoke execute on function public.mark_failed_document_version_cleaned(uuid, uuid) from public, anon;
grant execute on function public.create_document_version(uuid, uuid, text, text, bigint, text) to authenticated;
grant execute on function public.finalize_document_version(uuid, uuid) to authenticated;
grant execute on function public.fail_document_version(uuid, uuid) to authenticated;
grant execute on function public.mark_failed_document_version_cleaned(uuid, uuid) to authenticated;
