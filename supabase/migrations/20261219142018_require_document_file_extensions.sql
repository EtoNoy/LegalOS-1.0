-- Reject missing suffixes explicitly. SQL comparisons with NULL can otherwise
-- leave the whole MIME predicate UNKNOWN, which skips an IF NOT exception.
-- Apply the same rule to the incoming name and the normalised Storage name.
-- Keep existing signatures, grants and matter lock ordering.
set local lock_timeout = '3s';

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
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  target public.documents%rowtype;
  next_number integer;
  new_version public.document_versions%rowtype;
  clean_name text;
  extension text;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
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
  if _filename is null or char_length(btrim(_filename)) not between 1 and 255 then
    raise exception 'A valid filename is required.';
  end if;
  if _mime_type is null or btrim(_mime_type) = '' then
    raise exception 'A permitted MIME type is required.';
  end if;
  if _version_note is not null and char_length(_version_note) > 1000 then
    raise exception 'The version note is too long.';
  end if;

  clean_name := regexp_replace(normalize(_filename, NFKC), '[[:cntrl:]]', '_', 'g');
  clean_name := replace(replace(clean_name, '/', '_'), chr(92), '_');
  clean_name := regexp_replace(clean_name, '\.{2,}', '.', 'g');
  clean_name := btrim(clean_name);
  if clean_name = '' then
    raise exception 'A valid filename is required.';
  end if;

  extension := lower(substring(clean_name from '\.([^.]+)$'));
  if extension is null or btrim(left(clean_name, -1 - length(extension)), '. ') = '' then
    raise exception 'A filename and file extension are required.';
  end if;
  if not (
    (extension = 'pdf' and _mime_type = 'application/pdf')
    or (extension = 'doc' and _mime_type = 'application/msword')
    or (extension = 'docx' and _mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    or (extension = 'xls' and _mime_type = 'application/vnd.ms-excel')
    or (extension = 'xlsx' and _mime_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    or (extension = 'ppt' and _mime_type = 'application/vnd.ms-powerpoint')
    or (extension = 'pptx' and _mime_type = 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
    or (extension = 'rtf' and _mime_type = 'application/rtf')
    or (extension = 'txt' and _mime_type = 'text/plain')
    or (extension = 'csv' and _mime_type = 'text/csv')
    or (extension = 'eml' and _mime_type = 'message/rfc822')
    or (extension in ('jpg','jpeg') and _mime_type = 'image/jpeg')
    or (extension = 'png' and _mime_type = 'image/png')
    or (extension in ('tif','tiff') and _mime_type = 'image/tiff')
    or (extension = 'webp' and _mime_type = 'image/webp')
  ) then
    raise exception 'The file extension and permitted document type do not match.';
  end if;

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
$function$;

create or replace function public.create_document_with_initial_version(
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
  _mime_type text,
  _filename text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  created_document public.documents%rowtype;
  created_version public.document_versions%rowtype;
  resolved_client_id uuid := _client_id;
  target_matter public.matters%rowtype;
  target_folder public.document_folders%rowtype;
  extension text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to upload a document.';
  end if;
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  if _name is null or char_length(btrim(_name)) not between 1 and 255 then
    raise exception 'A valid document name is required.';
  end if;
  if _status is null or _status not in ('draft','received','reviewed','final','archived') then
    raise exception 'Choose a valid document status.';
  end if;
  if _file_size is null or _file_size <= 0 or _file_size > 52428800 then
    raise exception 'File size must be between 1 byte and 50 MiB.';
  end if;
  if _description is not null and char_length(_description) > 2000 then
    raise exception 'Document description is too long.';
  end if;
  if not coalesce(public.valid_document_tags(coalesce(_tags, '{}'::text[])), false) then
    raise exception 'Document tags must contain no more than 20 entries, each between 1 and 40 characters.';
  end if;

  -- Explicit NULL checks are essential: IF NOT (NULL) does not enter the
  -- exception branch in PL/pgSQL, so a nullable MIME value could otherwise pass.
  if _filename is null or char_length(btrim(_filename)) not between 1 and 255 then
    raise exception 'A valid filename is required.';
  end if;
  if _mime_type is null or btrim(_mime_type) = '' then
    raise exception 'A permitted MIME type is required.';
  end if;

  extension := lower(substring(btrim(_filename) from '\.([^.]+)$'));
  if extension is null or btrim(left(btrim(_filename), -1 - length(extension)), '. ') = '' then
    raise exception 'A filename and file extension are required.';
  end if;
  if not (
    (extension = 'pdf' and _mime_type = 'application/pdf')
    or (extension = 'doc' and _mime_type = 'application/msword')
    or (extension = 'docx' and _mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    or (extension = 'xls' and _mime_type = 'application/vnd.ms-excel')
    or (extension = 'xlsx' and _mime_type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    or (extension = 'ppt' and _mime_type = 'application/vnd.ms-powerpoint')
    or (extension = 'pptx' and _mime_type = 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
    or (extension = 'rtf' and _mime_type = 'application/rtf')
    or (extension = 'txt' and _mime_type = 'text/plain')
    or (extension = 'csv' and _mime_type = 'text/csv')
    or (extension = 'eml' and _mime_type = 'message/rfc822')
    or (extension in ('jpg','jpeg') and _mime_type = 'image/jpeg')
    or (extension = 'png' and _mime_type = 'image/png')
    or (extension in ('tif','tiff') and _mime_type = 'image/tiff')
    or (extension = 'webp' and _mime_type = 'image/webp')
  ) then
    raise exception 'The file extension and permitted document type do not match.';
  end if;

  if _matter_id is not null then
    select * into target_matter
    from public.matters
    where id = _matter_id and firm_id = _firm_id
    for share;
    if not found then
      raise exception 'Choose a matter belonging to this firm.';
    end if;
    if not public.can_access_matter(_matter_id) then
      raise exception 'You do not have access to this matter.';
    end if;
    if resolved_client_id is not null and target_matter.client_id is distinct from resolved_client_id then
      raise exception 'The selected matter must belong to the selected client.';
    end if;
    resolved_client_id := target_matter.client_id;
  elsif resolved_client_id is not null then
    if not exists (
      select 1 from public.clients
      where id = resolved_client_id and firm_id = _firm_id
    ) then
      raise exception 'Choose a client belonging to this firm.';
    end if;
  end if;

  if _folder_id is not null then
    select * into target_folder
    from public.document_folders
    where id = _folder_id and firm_id = _firm_id
    for share;
    if not found then
      raise exception 'Choose a folder belonging to this firm.';
    end if;
    if target_folder.scope = 'firm' and (resolved_client_id is not null or _matter_id is not null) then
      raise exception 'Firm folders are only for general firm documents.';
    elsif target_folder.scope = 'client' and target_folder.client_id is distinct from resolved_client_id then
      raise exception 'Choose a folder belonging to the selected client.';
    elsif target_folder.scope = 'matter' and target_folder.matter_id is distinct from _matter_id then
      raise exception 'Choose a folder belonging to the selected matter.';
    end if;
  end if;

  insert into public.documents (
    firm_id, created_by, name, category, description, tags, status,
    client_id, matter_id, folder_id
  ) values (
    _firm_id, auth.uid(), btrim(_name), nullif(btrim(coalesce(_category, '')), ''),
    nullif(btrim(coalesce(_description, '')), ''), coalesce(_tags, '{}'::text[]),
    _status, resolved_client_id, _matter_id, _folder_id
  )
  returning * into created_document;

  select * into created_version
  from public.create_document_version(
    _firm_id,
    created_document.id,
    _filename,
    _mime_type,
    _file_size,
    null
  );

  return jsonb_build_object(
    'id', created_document.id,
    'name', created_document.name,
    'storage_path', created_version.storage_path,
    'file_size', created_version.file_size,
    'mime_type', created_version.mime_type,
    'version_id', created_version.id
  );
end;
$$;
