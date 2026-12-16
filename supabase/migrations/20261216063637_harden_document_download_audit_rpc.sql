-- SECURITY DEFINER bypasses document_versions RLS, so enforce the
-- parent document's ethical wall inside the download-audit RPC itself.
create or replace function public.record_document_download_link(
  _firm_id uuid,
  _document_id uuid,
  _version_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  if not public.can_access_document(_document_id, _firm_id) then
    raise exception 'Document not found or access is restricted.';
  end if;

  if not exists (
    select 1 from public.document_versions
    where id = _version_id
      and document_id = _document_id
      and firm_id = _firm_id
      and status = 'available'
  ) then
    raise exception 'The requested document version is unavailable.';
  end if;

  insert into public.document_activity (
    firm_id, document_id, version_id, actor_id, action, details
  ) values (
    _firm_id, _document_id, _version_id, auth.uid(), 'download_link_created',
    jsonb_build_object('meaning', 'A short-lived signed download link was generated.')
  );
end;
$$;

revoke execute on function public.record_document_download_link(uuid, uuid, uuid) from public, anon;
grant execute on function public.record_document_download_link(uuid, uuid, uuid) to authenticated;
