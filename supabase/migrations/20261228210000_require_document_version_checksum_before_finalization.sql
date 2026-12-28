-- A version cannot become available until its client-computed SHA-256
-- metadata has been recorded. This is a completeness guard, not a server-side
-- verification of the object bytes; managed intake performs its own digest check.

create or replace function private.require_document_version_checksum()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'uploading'
    and new.status = 'available'
    and new.content_sha256 is null then
    raise exception 'A document checksum must be recorded before finalisation.';
  end if;
  return new;
end;
$$;

revoke all on function private.require_document_version_checksum()
  from public, anon, authenticated, service_role;

drop trigger if exists require_document_version_checksum on public.document_versions;
create trigger require_document_version_checksum
before update of status on public.document_versions
for each row
when (old.status = 'uploading' and new.status = 'available')
execute function private.require_document_version_checksum();

comment on function private.require_document_version_checksum() is
  'Requires checksum metadata before a pending document version is made available; the digest is client-computed and is not a server-side malware or content-integrity verdict.';
