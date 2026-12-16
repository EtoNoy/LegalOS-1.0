-- Make failed-upload cleanup and its audit record one atomic database operation.
-- The column is added defensively here because the immutable-version workflow
-- already depends on it; this forward migration repairs older deployments too.
alter table public.document_versions
  add column if not exists storage_cleaned_at timestamptz;

comment on column public.document_versions.storage_cleaned_at is
  'Timestamp confirming that the failed version object was removed from private storage.';

create or replace function public.complete_failed_document_version_cleanup(
  _firm_id uuid,
  _version_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.document_versions%rowtype;
  target public.documents%rowtype;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  -- Discover the parent first, then lock document -> matter -> version, matching
  -- the established document-version mutation lock order.
  select * into v
  from public.document_versions
  where id = _version_id
    and firm_id = _firm_id
    and uploaded_by = auth.uid()
    and status = 'failed';
  if not found then
    return false;
  end if;

  select * into target
  from public.documents
  where id = v.document_id and firm_id = _firm_id
  for update;
  if not found then
    return false;
  end if;

  if target.matter_id is not null then
    perform 1 from public.matters
    where id = target.matter_id and firm_id = _firm_id
    for share;
    if not found then
      return false;
    end if;
  end if;

  select * into v
  from public.document_versions
  where id = _version_id
    and firm_id = _firm_id
    and uploaded_by = auth.uid()
    and status = 'failed'
  for update;
  if not found or not public.can_access_document(v.document_id, _firm_id) then
    return false;
  end if;

  -- A retry after a lost response is safe. The storage deletion is performed
  -- before this RPC; this transaction records completion and its audit event.
  if v.storage_cleaned_at is null then
    update public.document_versions
    set storage_cleaned_at = now()
    where id = v.id;
  end if;

  if not exists (
    select 1 from public.document_activity
    where version_id = v.id and action = 'failed_file_removed'
  ) then
    insert into public.document_activity (
      firm_id, document_id, version_id, actor_id, action, details
    ) values (
      _firm_id, v.document_id, v.id, auth.uid(), 'failed_file_removed',
      jsonb_build_object(
        'version_number', v.version_number,
        'filename', v.original_filename
      )
    );
  end if;

  return true;
end;
$$;

revoke execute on function public.complete_failed_document_version_cleanup(uuid, uuid) from public, anon;
grant execute on function public.complete_failed_document_version_cleanup(uuid, uuid) to authenticated;

-- Prevent callers from using the old split operations to mark cleanup complete
-- without the corresponding audit record. The new RPC owns both operations.
revoke execute on function public.mark_failed_document_version_cleaned(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.record_failed_document_file_removal(uuid, uuid) from public, anon, authenticated;
