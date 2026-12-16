create table if not exists public.document_activity (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  document_id uuid not null,
  version_id uuid,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in (
    'upload_started','version_uploaded','upload_failed',
    'document_details_updated','download_link_created','failed_file_removed'
  )),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists document_activity_history_idx
  on public.document_activity (firm_id, document_id, created_at desc);

alter table public.document_activity enable row level security;
drop policy if exists "Firm members can read document activity" on public.document_activity;
create policy "Firm members can read document activity"
on public.document_activity for select to authenticated
using (public.is_firm_member(firm_id));

revoke all on public.document_activity from anon;
revoke insert, update, delete on public.document_activity from authenticated;
grant select on public.document_activity to authenticated;

create or replace function public.capture_document_version_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  activity_action text;
  activity_actor uuid;
begin
  if tg_op = 'INSERT' then
    activity_action := 'upload_started';
    activity_actor := new.uploaded_by;
    insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
    values (new.firm_id, new.document_id, new.id, activity_actor, activity_action,
      jsonb_build_object('version_number', new.version_number, 'filename', new.original_filename));
    return new;
  end if;

  if old.status is distinct from new.status then
    activity_action := case new.status
      when 'available' then 'version_uploaded'
      when 'failed' then 'upload_failed'
      else null
    end;
    if activity_action is not null then
      insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
      values (new.firm_id, new.document_id, new.id, new.uploaded_by, activity_action,
        jsonb_build_object('version_number', new.version_number, 'filename', new.original_filename, 'file_size', new.file_size));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists document_versions_capture_activity on public.document_versions;
create trigger document_versions_capture_activity
after insert or update of status on public.document_versions
for each row execute function public.capture_document_version_activity();

create or replace function public.capture_document_details_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  changed_fields jsonb := '[]'::jsonb;
begin
  if old.name is distinct from new.name then changed_fields := changed_fields || jsonb_build_array('name'); end if;
  if old.category is distinct from new.category then changed_fields := changed_fields || jsonb_build_array('category'); end if;
  if old.status is distinct from new.status then changed_fields := changed_fields || jsonb_build_array('status'); end if;
  if old.client_id is distinct from new.client_id then changed_fields := changed_fields || jsonb_build_array('client'); end if;
  if old.matter_id is distinct from new.matter_id then changed_fields := changed_fields || jsonb_build_array('matter'); end if;
  if old.folder_id is distinct from new.folder_id then changed_fields := changed_fields || jsonb_build_array('folder'); end if;

  if jsonb_array_length(changed_fields) > 0 then
    insert into public.document_activity (firm_id, document_id, actor_id, action, details)
    values (new.firm_id, new.id, auth.uid(), 'document_details_updated',
      jsonb_build_object('changed_fields', changed_fields));
  end if;
  return new;
end;
$$;

drop trigger if exists documents_capture_details_activity on public.documents;
create trigger documents_capture_details_activity
after update of name, category, status, client_id, matter_id, folder_id
on public.documents for each row
execute function public.capture_document_details_activity();

create or replace function public.record_document_download_link(_firm_id uuid, _document_id uuid, _version_id uuid)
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
  ) then
    raise exception 'The requested document version is unavailable.';
  end if;
  insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
  values (_firm_id, _document_id, _version_id, auth.uid(), 'download_link_created',
    jsonb_build_object('meaning', 'A short-lived signed download link was generated.'));
end;
$$;

revoke execute on function public.record_document_download_link(uuid, uuid, uuid) from public, anon;
grant execute on function public.record_document_download_link(uuid, uuid, uuid) to authenticated;

create or replace function public.record_failed_document_file_removal(_firm_id uuid, _version_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.document_versions%rowtype;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  select * into v from public.document_versions
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'failed'
    and storage_cleaned_at is not null;
  if not found then raise exception 'The failed upload cleanup could not be verified.'; end if;
  insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
  values (_firm_id, v.document_id, v.id, auth.uid(), 'failed_file_removed',
    jsonb_build_object('version_number', v.version_number, 'filename', v.original_filename));
end;
$$;

revoke execute on function public.record_failed_document_file_removal(uuid, uuid) from public, anon;
grant execute on function public.record_failed_document_file_removal(uuid, uuid) to authenticated;

comment on table public.document_activity is 'Append-only firm-scoped audit history for document uploads, revisions, filing changes, download-link creation and failed-file cleanup.';

revoke execute on function public.capture_document_version_activity() from public, anon, authenticated;
revoke execute on function public.capture_document_details_activity() from public, anon, authenticated;
