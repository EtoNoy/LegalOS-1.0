alter table public.document_activity
  drop constraint if exists document_activity_action_check;
alter table public.document_activity
  add constraint document_activity_action_check check (action in (
    'upload_started','version_uploaded','upload_failed',
    'document_details_updated','download_link_created','preview_link_created',
    'failed_file_removed'
  ));

create or replace function public.record_document_preview_link(_firm_id uuid, _document_id uuid, _version_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if not exists (
    select 1 from public.document_versions
    where id = _version_id and document_id = _document_id
      and firm_id = _firm_id and status = 'available'
      and mime_type in ('application/pdf','image/jpeg','image/png','image/webp','image/gif')
  ) then
    raise exception 'This document version cannot be previewed.';
  end if;
  insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
  values (_firm_id, _document_id, _version_id, auth.uid(), 'preview_link_created',
    jsonb_build_object('meaning', 'A short-lived secure preview link was generated.'));
end;
$$;

revoke execute on function public.record_document_preview_link(uuid, uuid, uuid) from public, anon;
grant execute on function public.record_document_preview_link(uuid, uuid, uuid) to authenticated;
