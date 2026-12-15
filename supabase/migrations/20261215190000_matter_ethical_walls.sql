-- Matter-level ethical walls for confidential legal files.
-- Existing matters remain firm-visible until an owner explicitly restricts them.

alter table public.matters
  add column if not exists is_restricted boolean not null default false;

create table if not exists public.matter_access_grants (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint matter_access_grants_unique unique (matter_id, user_id),
  constraint matter_access_grants_matter_firm_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);

create index if not exists matter_access_grants_user_firm_idx
  on public.matter_access_grants (firm_id, user_id, matter_id);

alter table public.matter_access_grants enable row level security;
revoke all on public.matter_access_grants from anon, authenticated;
grant select on public.matter_access_grants to authenticated;

create or replace function public.can_access_matter(_matter_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matters m
    where m.id = _matter_id
      and public.is_firm_member(m.firm_id)
      and (
        not m.is_restricted
        or public.has_firm_role(m.firm_id, array['owner']::public.firm_role[])
        or exists (
          select 1 from public.matter_access_grants g
          where g.matter_id = m.id
            and g.firm_id = m.firm_id
            and g.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.can_access_document(_document_id uuid, _firm_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.documents d
    where d.id = _document_id
      and d.firm_id = _firm_id
      and public.is_firm_member(d.firm_id)
      and (d.matter_id is null or public.can_access_matter(d.matter_id))
  );
$$;

revoke all on function public.can_access_matter(uuid) from public, anon;

drop policy if exists "Matter access grants visible to firm members" on public.matter_access_grants;
create policy "Matter access grants visible to firm members"
on public.matter_access_grants for select to authenticated
using (
  public.is_firm_member(firm_id)
  and (
    public.has_firm_role(firm_id, array['owner']::public.firm_role[])
    or user_id = auth.uid()
    or public.can_access_matter(matter_id)
  )
);

revoke all on function public.can_access_document(uuid, uuid) from public, anon;
grant execute on function public.can_access_matter(uuid) to authenticated;
grant execute on function public.can_access_document(uuid, uuid) to authenticated;

-- Related operational records inherit the matter's ethical wall.
drop policy if exists "Matter folder ethical wall" on public.document_folders;
create policy "Matter folder ethical wall"
on public.document_folders as restrictive for all to authenticated
using (matter_id is null or public.can_access_matter(matter_id))
with check (matter_id is null or public.can_access_matter(matter_id));

drop policy if exists "Matter task ethical wall" on public.tasks;
create policy "Matter task ethical wall"
on public.tasks as restrictive for all to authenticated
using (matter_id is null or public.can_access_matter(matter_id))
with check (matter_id is null or public.can_access_matter(matter_id));

drop policy if exists "Matter communication ethical wall" on public.communications;
create policy "Matter communication ethical wall"
on public.communications as restrictive for all to authenticated
using (matter_id is null or public.can_access_matter(matter_id))
with check (matter_id is null or public.can_access_matter(matter_id));

drop policy if exists "Matter invoice ethical wall" on public.invoices;
create policy "Matter invoice ethical wall"
on public.invoices as restrictive for all to authenticated
using (matter_id is null or public.can_access_matter(matter_id))
with check (matter_id is null or public.can_access_matter(matter_id));

drop policy if exists "Matter payment ethical wall" on public.payments;
create policy "Matter payment ethical wall"
on public.payments as restrictive for all to authenticated
using (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_id and i.firm_id = payments.firm_id
      and (i.matter_id is null or public.can_access_matter(i.matter_id))
  )
)
with check (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_id and i.firm_id = payments.firm_id
      and (i.matter_id is null or public.can_access_matter(i.matter_id))
  )
);

-- Restrictive policies are layered over existing firm membership policies.
-- They narrow access without replacing the existing CRUD authorization rules.
drop policy if exists "Matter ethical wall" on public.matters;
create policy "Matter ethical wall"
on public.matters as restrictive for all to authenticated
using (public.can_access_matter(id))
with check (public.can_access_matter(id));

drop policy if exists "Document ethical wall" on public.documents;
create policy "Document ethical wall"
on public.documents as restrictive for all to authenticated
using (public.can_access_document(id, firm_id))
with check (
  public.is_firm_member(firm_id)
  and (matter_id is null or public.can_access_matter(matter_id))
);

drop policy if exists "Document version ethical wall" on public.document_versions;
create policy "Document version ethical wall"
on public.document_versions as restrictive for all to authenticated
using (public.can_access_document(document_id, firm_id))
with check (public.can_access_document(document_id, firm_id));

drop policy if exists "Document activity ethical wall" on public.document_activity;
create policy "Document activity ethical wall"
on public.document_activity as restrictive for all to authenticated
using (public.can_access_document(document_id, firm_id))
with check (public.can_access_document(document_id, firm_id));

drop policy if exists "Private legal storage ethical wall" on storage.objects;
create policy "Private legal storage ethical wall"
on storage.objects as restrictive for all to authenticated
using (
  bucket_id <> 'legal-documents'
  or exists (
    select 1 from public.document_versions v
    where v.storage_path = storage.objects.name
      and public.can_access_document(v.document_id, v.firm_id)
  )
)
with check (
  bucket_id <> 'legal-documents'
  or exists (
    select 1 from public.document_versions v
    where v.storage_path = storage.objects.name
      and public.can_access_document(v.document_id, v.firm_id)
  )
);

create table if not exists public.matter_access_activity (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('matter_restricted','matter_unrestricted','access_grants_changed')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);
create index if not exists matter_access_activity_history_idx
  on public.matter_access_activity (firm_id, matter_id, created_at desc);
alter table public.matter_access_activity enable row level security;
revoke all on public.matter_access_activity from anon, authenticated;
grant select on public.matter_access_activity to authenticated;
create policy "Matter access activity visible to authorised members"
on public.matter_access_activity for select to authenticated
using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

create or replace function public.set_matter_access(
  _firm_id uuid,
  _matter_id uuid,
  _restricted boolean,
  _user_ids uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  previous_restricted boolean;
  selected_count integer;
begin
  if not public.has_firm_role(_firm_id, array['owner']::public.firm_role[]) then
    raise exception 'Only active firm owners can change matter access.';
  end if;

  select is_restricted into previous_restricted
  from public.matters
  where id = _matter_id and firm_id = _firm_id
  for update;
  if not found then raise exception 'Matter not found in this firm.'; end if;

  if _restricted then
    if coalesce(array_length(_user_ids, 1), 0) = 0 then
      raise exception 'Choose at least one authorised team member before restricting this matter.';
    end if;
    select count(distinct user_id) into selected_count
    from public.firm_memberships
    where firm_id = _firm_id
      and status = 'active'
      and user_id = any(_user_ids);
    if selected_count <> (select count(distinct selected.user_id) from unnest(_user_ids) as selected(user_id)) then
      raise exception 'Every authorised person must be an active member of this firm.';
    end if;
  end if;

  update public.matters set is_restricted = _restricted
  where id = _matter_id and firm_id = _firm_id;

  delete from public.matter_access_grants
  where matter_id = _matter_id and firm_id = _firm_id;

  if _restricted then
    insert into public.matter_access_grants (firm_id, matter_id, user_id, granted_by)
    select _firm_id, _matter_id, distinct_users.user_id, auth.uid()
    from (select distinct unnest(_user_ids) as user_id) distinct_users;
  end if;

  insert into public.matter_access_activity (firm_id, matter_id, actor_id, action, details)
  values (
    _firm_id, _matter_id, auth.uid(),
    case when previous_restricted is distinct from _restricted
      then case when _restricted then 'matter_restricted' else 'matter_unrestricted' end
      else 'access_grants_changed' end,
    jsonb_build_object(
      'restricted', _restricted,
      'authorised_user_ids', case when _restricted then to_jsonb(_user_ids) else '[]'::jsonb end
    )
  );
end;
$$;

revoke execute on function public.set_matter_access(uuid, uuid, boolean, uuid[]) from public, anon;
grant execute on function public.set_matter_access(uuid, uuid, boolean, uuid[]) to authenticated;

comment on column public.matters.is_restricted is 'When true, only explicitly granted active members and firm owners can access the matter and its documents.';
comment on table public.matter_access_grants is 'Explicit user grants for matters protected by an ethical wall.';
comment on table public.matter_access_activity is 'Owner-managed matter restriction and access-grant history.';


-- Re-assert access inside SECURITY DEFINER RPCs: those functions bypass table RLS.
create or replace function public.create_document_version(
  _firm_id uuid, _document_id uuid, _filename text, _mime_type text,
  _file_size bigint, _version_note text default null
)
returns public.document_versions
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.documents%rowtype;
  next_number integer;
  new_version public.document_versions%rowtype;
  clean_name text;
begin
  if not public.is_firm_member(_firm_id) then raise exception 'Your firm membership is no longer active.'; end if;
  select * into target from public.documents
    where id = _document_id and firm_id = _firm_id for update;
  if not found or not public.can_access_document(_document_id, _firm_id) then
    raise exception 'Document not found or access is restricted.';
  end if;
  if _file_size is null or _file_size <= 0 or _file_size > 52428800 then
    raise exception 'File size must be between 1 byte and 50 MiB.';
  end if;
  clean_name := regexp_replace(normalize(_filename, NFKC), '[[:cntrl:]]', '_', 'g');
  clean_name := replace(replace(clean_name, '/', '_'), chr(92), '_');
  clean_name := regexp_replace(clean_name, '\.\.+', '.', 'g');
  if clean_name = '' then raise exception 'A valid filename is required.'; end if;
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
$$;

create or replace function public.finalize_document_version(_firm_id uuid, _version_id uuid)
returns public.document_versions
language plpgsql
security definer
set search_path = public
as $$
declare v public.document_versions%rowtype;
begin
  select * into v from public.document_versions
    where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid() for update;
  if not found or v.status <> 'uploading' then raise exception 'This document upload is no longer pending.'; end if;
  if not public.is_firm_member(_firm_id) or not public.can_access_document(v.document_id, _firm_id) then
    raise exception 'Document access is restricted or your firm membership is no longer active.';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'legal-documents' and name = v.storage_path) then
    raise exception 'The uploaded file is not present in private storage.';
  end if;
  update public.document_versions set status = 'available' where id = v.id returning * into v;
  update public.documents set current_version_id = v.id, storage_path = v.storage_path,
    file_size = v.file_size, mime_type = v.mime_type,
    status = case when status = 'upload_failed' then 'received' else status end, updated_at = now()
  where id = v.document_id and firm_id = _firm_id;
  return v;
end;
$$;

create or replace function public.fail_document_version(_firm_id uuid, _version_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_firm_member(_firm_id) then raise exception 'Your firm membership is no longer active.'; end if;
  update public.document_versions v set status = 'failed'
  where v.id = _version_id and v.firm_id = _firm_id and v.uploaded_by = auth.uid()
    and v.status = 'uploading' and public.can_access_document(v.document_id, v.firm_id);
end;
$$;

create or replace function public.mark_failed_document_version_cleaned(_firm_id uuid, _version_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare changed_count integer;
begin
  update public.document_versions v set storage_cleaned_at = now()
  where v.id = _version_id and v.firm_id = _firm_id and v.uploaded_by = auth.uid()
    and v.status = 'failed' and v.storage_cleaned_at is null
    and public.is_firm_member(_firm_id) and public.can_access_document(v.document_id, v.firm_id);
  get diagnostics changed_count = row_count;
  return changed_count = 1;
end;
$$;

create or replace function public.record_document_download_link(_firm_id uuid, _document_id uuid, _version_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_access_document(_document_id, _firm_id) then raise exception 'Document access is restricted.'; end if;
  if not exists (select 1 from public.document_versions where id = _version_id and document_id = _document_id and firm_id = _firm_id and status = 'available') then
    raise exception 'The requested document version is unavailable.';
  end if;
  insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
  values (_firm_id, _document_id, _version_id, auth.uid(), 'download_link_created',
    jsonb_build_object('meaning', 'A short-lived signed download link was generated.'));
end;
$$;

create or replace function public.record_document_preview_link(_firm_id uuid, _document_id uuid, _version_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.document_versions%rowtype;
begin
  if not public.can_access_document(_document_id, _firm_id) then raise exception 'Document access is restricted.'; end if;
  select * into v from public.document_versions
  where id = _version_id and document_id = _document_id and firm_id = _firm_id and status = 'available';
  if not found or v.mime_type not in ('application/pdf','image/jpeg','image/png','image/webp','image/gif') then
    raise exception 'The requested document preview is unavailable.';
  end if;
  insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
  values (_firm_id, _document_id, _version_id, auth.uid(), 'preview_link_created',
    jsonb_build_object('meaning', 'A short-lived signed preview link was generated.'));
end;
$$;

create or replace function public.record_failed_document_file_removal(_firm_id uuid, _version_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.document_versions%rowtype;
begin
  select * into v from public.document_versions
  where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid()
    and status = 'failed' and storage_cleaned_at is not null;
  if not found or not public.is_firm_member(_firm_id) or not public.can_access_document(v.document_id, _firm_id) then
    raise exception 'The failed upload cleanup could not be verified.';
  end if;
  insert into public.document_activity (firm_id, document_id, version_id, actor_id, action, details)
  values (_firm_id, v.document_id, v.id, auth.uid(), 'failed_file_removed',
    jsonb_build_object('version_number', v.version_number, 'filename', v.original_filename));
end;
$$;
