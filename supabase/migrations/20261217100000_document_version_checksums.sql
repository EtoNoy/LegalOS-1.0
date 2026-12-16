-- Record a SHA-256 digest for each completed file version. This supports
-- integrity checks and later duplicate detection without exposing cross-wall data.
alter table public.document_versions
  add column if not exists content_sha256 text;

alter table public.document_versions
  add constraint document_versions_content_sha256_format
  check (content_sha256 is null or content_sha256 ~ '^[0-9a-f]{64}$');

create index if not exists document_versions_firm_checksum_idx
  on public.document_versions (firm_id, content_sha256)
  where status = 'available' and content_sha256 is not null;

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
  if old.status = 'uploading' and new.status = 'uploading'
    and old.content_sha256 is null and new.content_sha256 is not null
    and old.storage_cleaned_at is not distinct from new.storage_cleaned_at then
    return new;
  end if;
  if old.content_sha256 is distinct from new.content_sha256 then
    raise exception 'Document version checksums are immutable.';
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

create or replace function public.record_document_version_checksum(
  _firm_id uuid,
  _version_id uuid,
  _content_sha256 text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.document_versions%rowtype;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if _content_sha256 is null or _content_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'A valid SHA-256 checksum is required.';
  end if;
  select * into target
  from public.document_versions
  where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid()
  for update;
  if not found or target.status <> 'uploading' then
    raise exception 'This document upload is no longer pending.';
  end if;
  if not public.can_access_document(target.document_id, _firm_id) then
    raise exception 'Document access is restricted.';
  end if;
  if target.content_sha256 is not null and target.content_sha256 <> _content_sha256 then
    raise exception 'The checksum for this upload has already been recorded.';
  end if;
  update public.document_versions
  set content_sha256 = _content_sha256
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'uploading'
    and content_sha256 is null;
end;
$$;

revoke all on function public.record_document_version_checksum(uuid, uuid, text) from public, anon;
grant execute on function public.record_document_version_checksum(uuid, uuid, text) to authenticated;

comment on column public.document_versions.content_sha256 is
  'SHA-256 digest computed from the uploaded file by the client; useful for integrity comparison and duplicate detection, not a server-side malware verdict.';
