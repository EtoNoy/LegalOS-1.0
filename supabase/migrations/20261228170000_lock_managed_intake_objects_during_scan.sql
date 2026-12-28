-- Fence managed-import objects once a scanner lease is issued.
-- Storage writes take a shared lock on the intake row; claiming a scan takes
-- an update lock. An in-flight upload therefore finishes before scanning starts,
-- and no later update can replace the bytes covered by the scanner verdict.

alter table private.intake
  drop constraint if exists intake_state_check;

alter table private.intake
  add constraint intake_state_check
  check (state in ('pending','scanning','clean','infected','mismatch','error'));

create or replace function public.can_write_document_storage_object(_path text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  _version uuid;
  _state text;
  _lease uuid;
begin
  select v.id into _version
  from public.document_versions v
  where v.storage_path = _path
    and v.status = 'uploading'
    and v.uploaded_by = auth.uid()
    and public.can_access_document(v.document_id, v.firm_id)
  limit 1;

  if _version is null then
    return false;
  end if;

  -- Hold this lock until the Storage INSERT/UPDATE transaction commits. The
  -- scanner claim updates the same row and cannot start until prior writes end.
  select i.state, i.lease into _state, _lease
  from private.intake i
  where i.version = _version
  for share;

  if not found then
    -- Ordinary Document Centre uploads have no managed-intake row and retain
    -- their existing upload/resume behaviour.
    return true;
  end if;

  return _state = 'pending' and _lease is null;
end;
$$;

revoke all on function public.can_write_document_storage_object(text)
  from public, anon, service_role;
grant execute on function public.can_write_document_storage_object(text)
  to authenticated;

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
);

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
);

create or replace function public.intake_claim()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  j record;
  token uuid := gen_random_uuid();
begin
  select i.item, i.digest, v.storage_path, v.file_size, v.mime_type, o.id
  into j
  from private.intake i
  join public.document_versions v on v.id = i.version
  join storage.objects o on o.bucket_id = 'legal-documents' and o.name = v.storage_path
  where i.state in ('pending','error','scanning')
    and i.due <= now()
    and i.attempts < 3
    and v.status = 'uploading'
    and v.content_sha256 = i.digest
    and v.storage_cleaned_at is null
  order by i.due, i.item
  limit 1
  for update of i skip locked;

  if not found then
    return null;
  end if;

  update private.intake
  set state = 'scanning',
      object_id = j.id,
      lease = token,
      attempts = attempts + 1,
      due = now() + interval '5 minutes'
  where item = j.item;

  return jsonb_build_object(
    'lease', token,
    'path', j.storage_path,
    'digest', j.digest,
    'size', j.file_size,
    'mime', j.mime_type
  );
end;
$$;

create or replace function public.intake_finish(_lease uuid, _verdict text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if _verdict is null or _verdict not in ('clean','infected','mismatch','error') then
    raise exception 'Invalid verdict';
  end if;

  update private.intake i
  set state = _verdict,
      lease = null,
      checked = now(),
      due = now() + interval '1 minute' * i.attempts
  from public.document_versions v
  join storage.objects o on o.bucket_id = 'legal-documents' and o.name = v.storage_path
  where i.lease = _lease
    and i.state = 'scanning'
    and i.due > now()
    and v.id = i.version
    and v.status = 'uploading'
    and v.content_sha256 = i.digest
    and o.id = i.object_id;

  return found;
end;
$$;

create or replace function private.enforce_intake()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  i private.intake;
begin
  select * into i from private.intake where version = new.id;

  if found and (
    i.state <> 'clean'
    or i.lease is not null
    or i.digest is distinct from new.content_sha256
    or i.actor is distinct from auth.uid()
    or not coalesce(public.has_firm_role(i.firm, array['owner','solicitor']::public.firm_role[]), false)
    or not exists (
      select from public.documents d
      where d.id = new.document_id
        and d.matter_id = i.matter
        and d.firm_id = i.firm
        and d.status <> 'archived'
    )
    or not exists (
      select from storage.objects o
      where o.id = i.object_id
        and o.name = new.storage_path
        and o.bucket_id = 'legal-documents'
    )
  ) then
    raise exception 'Import not cleared';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_intake() from public, anon, authenticated, service_role;

comment on function public.can_write_document_storage_object(text) is
  'Serializes Storage writes against managed-intake scanner claims and blocks replacement once scanning has begun; ordinary uploads without an intake row retain their existing path.';
