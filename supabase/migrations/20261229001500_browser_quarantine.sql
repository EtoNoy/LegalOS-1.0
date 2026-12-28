-- Activate only through the administrative migration/operations connection.
-- Every ordinary reservation in an enrolled firm joins the scanner queue
-- before its storage path is returned. No browser role may opt out.
create table private.quarantine_firms (
  firm uuid primary key references public.firms(id) on delete cascade,
  enabled_at timestamptz not null default now()
);
alter table private.quarantine_firms enable row level security;
revoke all on private.quarantine_firms from public,anon,authenticated,service_role;

alter table private.intake
  add column browser boolean not null default false,
  alter column matter drop not null,
  alter column digest drop not null,
  add constraint intake_identity check (
    (browser or (matter is not null and digest is not null))
    and (digest is not null or state='pending')
  );

create function private.queue_browser_version() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status <> 'uploading' then return new; end if;
  if tg_op='INSERT' and exists(select from private.quarantine_firms where firm=new.firm_id) then
    insert into private.intake(item,firm,actor,matter,version,digest,browser)
    select gen_random_uuid(),new.firm_id,new.uploaded_by,d.matter_id,new.id,new.content_sha256,true
    from public.documents d where d.id=new.document_id and d.firm_id=new.firm_id;
    if not found then raise exception 'Invalid filing destination'; end if;
  elsif tg_op='UPDATE' and new.content_sha256 is distinct from old.content_sha256 then
    update private.intake set digest=new.content_sha256
    where version=new.id and browser and state='pending' and digest is null;
  end if;
  return new;
end $$;
revoke all on function private.queue_browser_version() from public,anon,authenticated,service_role;
create trigger queue_browser_version after insert or update of content_sha256 on public.document_versions
for each row execute function private.queue_browser_version();

-- Managed intake reserves via the same creation RPC. Adopt only the fresh
-- placeholder in that transaction, retaining the stricter operator checks.
create or replace function public.intake_prepare(_firm uuid,_matter uuid,_item uuid,_filename text,_size bigint,_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i private.intake; v public.document_versions; created jsonb; mime text;
begin
 if auth.uid() is null or not coalesce(public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]),false)
 or not coalesce(public.can_access_matter(_matter),false)
 or not exists(select from public.matters where id=_matter and firm_id=_firm)
 then raise exception 'Unavailable';end if;
 if _item is null or _filename is null or _filename<>btrim(_filename) or strpos(_filename,'..')>0 or _filename !~ '^[a-zA-Z0-9_ -][a-zA-Z0-9_. -]{0,235}[.](pdf|txt|csv)$'
 or _digest is null or _digest !~ '^[0-9a-f]{64}$' then raise exception 'Invalid import';end if;
 perform pg_advisory_xact_lock(hashtextextended(_item::text,0));
 select * into i from private.intake where item=_item;
 if not found then
  mime:=case when _filename like '%.pdf' then 'application/pdf' when _filename like '%.csv' then 'text/csv' else 'text/plain' end;
  created:=public.create_document_with_initial_version(_firm,_filename,'Other','received',null,_matter,null,_size,null,'{}',mime,_filename);
  insert into private.intake(item,firm,actor,matter,version,digest)
   values(_item,_firm,auth.uid(),_matter,(created->>'version_id')::uuid,_digest)
   on conflict (version) do update set item=excluded.item,browser=false,digest=excluded.digest
   where intake.browser and intake.digest is null and intake.state='pending'
     and intake.actor=excluded.actor and intake.firm=excluded.firm and intake.matter=excluded.matter
   returning * into i;
  if not found then raise exception 'Unavailable'; end if;
 end if;
 select dv.* into v from public.document_versions dv join public.documents d on d.id=dv.document_id
  where dv.id=i.version and dv.firm_id=_firm and d.matter_id=_matter and d.status<>'archived'
   and dv.uploaded_by=auth.uid() and public.can_access_document(d.id,_firm);
 if not found or (i.actor,i.firm,i.matter,i.digest,v.original_filename,v.file_size)
   is distinct from (auth.uid(),_firm,_matter,_digest,_filename,_size) then raise exception 'Unavailable'; end if;
 return jsonb_build_object('version',v.id,'path',v.storage_path,'mime',v.mime_type,'status',v.status,'scan',case when i.state in ('pending','scanning') and i.attempts>=3 and i.due<=now() then 'error' else i.state end,
  'present',exists(select from storage.objects where bucket_id='legal-documents' and name=v.storage_path),
  'recorded',v.content_sha256=i.digest,'attempts',i.attempts);
end $$;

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

  if not found then
    if exists(select from private.quarantine_firms where firm=new.firm_id) then
      raise exception 'No scan reservation. Start a new upload.';
    end if;
    return new;
  end if;
  if i.browser and i.state <> 'clean' then
    if i.state in ('infected','mismatch') or (i.attempts>=3 and (i.state='error' or i.due<=now())) then
      raise exception 'Security scan blocked this file. Contact your administrator.';
    end if;
    raise exception 'Security scan pending. Check release again later.';
  end if;
  if (
    i.state <> 'clean'
    or i.lease is not null
    or i.digest is distinct from new.content_sha256
    or i.actor is distinct from auth.uid()
    or i.firm is distinct from new.firm_id
    or i.actor is distinct from new.uploaded_by
    or not coalesce(public.can_access_document(new.document_id,i.firm),false)
    or (not i.browser and not coalesce(public.has_firm_role(i.firm, array['owner','solicitor']::public.firm_role[]), false))
    or not exists (
      select from public.documents d
      where d.id = new.document_id
        and d.matter_id is not distinct from i.matter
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
