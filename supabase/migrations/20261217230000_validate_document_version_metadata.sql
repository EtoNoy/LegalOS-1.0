-- Validate document-version metadata at the database boundary as well as in
-- the server action. Authenticated clients can call SECURITY DEFINER RPCs directly,
-- so application-only MIME/filename checks are not an adequate trust boundary.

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

comment on function public.create_document_version(uuid, uuid, text, text, bigint, text) is
  'Creates a matter-access-checked document version and validates file metadata and extension/MIME pairing at the database boundary.';
));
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

comment on function public.create_document_version(uuid, uuid, text, text, bigint, text) is
  'Creates a matter-access-checked document version and validates file metadata and extension/MIME pairing at the database boundary.';
