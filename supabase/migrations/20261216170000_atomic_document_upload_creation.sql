-- Create the logical document and its first pending immutable version atomically.
-- If version creation or ethical-wall validation fails, the document insert rolls back too.
create or replace function public.create_document_upload(
  _firm_id uuid,
  _name text,
  _category text,
  _status text,
  _client_id uuid,
  _matter_id uuid,
  _folder_id uuid,
  _file_size bigint,
  _description text,
  _tags text[],
  _filename text,
  _mime_type text
)
returns table (
  document_id uuid,
  document_name text,
  storage_path text,
  file_size bigint,
  mime_type text,
  version_id uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  resolved_client_id uuid := _client_id;
  matter_client_id uuid;
  folder_row public.document_folders%rowtype;
  new_document public.documents%rowtype;
  new_version public.document_versions%rowtype;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if _name is null or btrim(_name) = '' or length(_name) > 255 then
    raise exception 'Enter a valid document name.';
  end if;
  if _status not in ('draft', 'received', 'reviewed', 'final', 'archived') then
    raise exception 'Choose a valid document status.';
  end if;
  if length(coalesce(_category, '')) > 100 or length(coalesce(_description, '')) > 2000 then
    raise exception 'Document filing details exceed the allowed length.';
  end if;
  if _file_size is null or _file_size <= 0 or _file_size > 52428800 then
    raise exception 'File size must be between 1 byte and 50 MiB.';
  end if;
  -- Do not rely on the TypeScript wrapper for file-type validation: this RPC
  -- is directly executable by authenticated clients.
  if not (
    (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) in ('jpg', 'jpeg') and _mime_type = 'image/jpeg')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'png' and _mime_type = 'image/png')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) in ('tif', 'tiff') and _mime_type = 'image/tiff')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'webp' and _mime_type = 'image/webp')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'pdf' and _mime_type = 'application/pdf')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'doc' and _mime_type = 'application/msword')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'docx' and _mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'xls' and _mime_type = 'application/vnd.ms-excel')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'xlsx' and _mime_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'ppt' and _mime_type = 'application/vnd.ms-powerpoint')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'pptx' and _mime_type = 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'rtf' and _mime_type = 'application/rtf')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'txt' and _mime_type = 'text/plain')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'csv' and _mime_type = 'text/csv')
    or (lower(split_part(coalesce(_filename, ''), '.', array_length(string_to_array(coalesce(_filename, ''), '.'), 1))) = 'eml' and _mime_type = 'message/rfc822')
  ) then
    raise exception 'This file type is not permitted for secure document storage.';
  end if;
  if _tags is null then _tags := array[]::text[]; end if;
  if exists (select 1 from unnest(_tags) as tags(tag) where tag is null or length(btrim(tag)) not between 1 and 40) then
    raise exception 'Each document tag must be between 1 and 40 characters.';
  end if;
  if cardinality(_tags) > 20 then raise exception 'A maximum of 20 document tags is allowed.'; end if;

  if _matter_id is not null then
    select client_id into matter_client_id
    from public.matters
    where id = _matter_id and firm_id = _firm_id
    for share;
    if not found then raise exception 'Choose a matter belonging to this firm.'; end if;
    if resolved_client_id is not null and matter_client_id is distinct from resolved_client_id then
      raise exception 'The selected matter must belong to the selected client.';
    end if;
    resolved_client_id := matter_client_id;
  end if;

  if resolved_client_id is not null and not exists (
    select 1 from public.clients where id = resolved_client_id and firm_id = _firm_id
  ) then
    raise exception 'Choose a client belonging to this firm.';
  end if;

  if _folder_id is not null then
    select * into folder_row from public.document_folders
    where id = _folder_id and firm_id = _firm_id;
    if not found then raise exception 'Choose a folder belonging to this firm.'; end if;
    if folder_row.scope = 'firm' and (resolved_client_id is not null or _matter_id is not null) then
      raise exception 'Firm folders are only for general firm documents.';
    end if;
    if folder_row.scope = 'client' and folder_row.client_id is distinct from resolved_client_id then
      raise exception 'Choose a folder belonging to the selected client.';
    end if;
    if folder_row.scope = 'matter' and folder_row.matter_id is distinct from _matter_id then
      raise exception 'Choose a folder belonging to the selected matter.';
    end if;
  end if;

  insert into public.documents (
    firm_id, created_by, name, category, description, tags, status,
    client_id, matter_id, folder_id
  ) values (
    _firm_id, auth.uid(), _name, nullif(btrim(_category), ''),
    nullif(btrim(_description), ''), _tags, _status,
    resolved_client_id, _matter_id, _folder_id
  ) returning * into new_document;

  -- This existing RPC locks the new document, checks matter access, assigns
  -- a unique immutable storage path, and creates the uploading version.
  select * into new_version from public.create_document_version(
    _firm_id, new_document.id, _filename, _mime_type, _file_size, null
  );

  return query select
    new_document.id, new_document.name, new_version.storage_path,
    new_version.file_size, new_version.mime_type, new_version.id;
end;
$$;

revoke execute on function public.create_document_upload(uuid, text, text, text, uuid, uuid, uuid, bigint, text, text[], text, text) from public, anon;
grant execute on function public.create_document_upload(uuid, text, text, text, uuid, uuid, uuid, bigint, text, text[], text, text) to authenticated;
