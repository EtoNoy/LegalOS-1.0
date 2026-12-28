-- Managed imports use the existing private uploading state until a trusted verdict.
create table private.intake (
 item uuid primary key, firm uuid not null, actor uuid not null, matter uuid not null,
 version uuid unique not null references public.document_versions(id) on delete cascade,
 digest text not null check(digest ~ '^[a-f0-9]{64}$'),
 state text not null default 'pending' check(state in ('pending','clean','infected','mismatch','error')),
 object_id uuid, lease uuid unique, due timestamptz not null default now(),
 attempts integer not null default 0, checked timestamptz
);
alter table private.intake enable row level security;
revoke all on private.intake from public,anon,authenticated,service_role;
create index intake_due on private.intake(due,item) where state in ('pending','error') and attempts<3;

create function public.intake_prepare(_firm uuid,_matter uuid,_item uuid,_filename text,_size bigint,_digest text)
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
   values(_item,_firm,auth.uid(),_matter,(created->>'version_id')::uuid,_digest) returning * into i;
 end if;
 select dv.* into v from public.document_versions dv join public.documents d on d.id=dv.document_id
  where dv.id=i.version and dv.firm_id=_firm and d.matter_id=_matter and d.status<>'archived'
   and dv.uploaded_by=auth.uid() and public.can_access_document(d.id,_firm);
 if not found or (i.actor,i.firm,i.matter,i.digest,v.original_filename,v.file_size)
   is distinct from (auth.uid(),_firm,_matter,_digest,_filename,_size) then raise exception 'Unavailable'; end if;
 return jsonb_build_object('version',v.id,'path',v.storage_path,'mime',v.mime_type,'status',v.status,'scan',case when i.state='pending' and i.attempts>=3 and i.due<=now() then 'error' else i.state end,
  'present',exists(select from storage.objects where bucket_id='legal-documents' and name=v.storage_path),
  'recorded',v.content_sha256=i.digest,'attempts',i.attempts);
end $$;

create function public.intake_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare j record; token uuid:=gen_random_uuid();
begin
 select i.item,i.digest,v.storage_path,v.file_size,v.mime_type,o.id into j
 from private.intake i join public.document_versions v on v.id=i.version
 join storage.objects o on o.bucket_id='legal-documents' and o.name=v.storage_path
 where i.state in ('pending','error') and i.due<=now() and i.attempts<3
 and v.status='uploading' and v.content_sha256=i.digest and v.storage_cleaned_at is null
 order by i.due,i.item limit 1 for update of i skip locked;
 if not found then return null;end if;
 update private.intake set object_id=j.id,lease=token,attempts=attempts+1,due=now()+interval '5 minutes' where item=j.item;
 return jsonb_build_object('lease',token,'path',j.storage_path,'digest',j.digest,'size',j.file_size,'mime',j.mime_type);
end $$;

create function public.intake_finish(_lease uuid,_verdict text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if _verdict is null or _verdict not in ('clean','infected','mismatch','error') then raise exception 'Invalid verdict';end if;
 update private.intake i set state=_verdict,lease=null,checked=now(),due=now()+interval '1 minute'*i.attempts
 from public.document_versions v join storage.objects o on o.bucket_id='legal-documents' and o.name=v.storage_path
 where i.lease=_lease and i.due>now() and v.id=i.version and v.status='uploading' and v.content_sha256=i.digest and o.id=i.object_id;
 return found;
end $$;

create function private.enforce_intake() returns trigger language plpgsql security definer set search_path='' as $$
declare i private.intake;
begin
 select * into i from private.intake where version=new.id;
 if found and (i.state<>'clean' or i.digest is distinct from new.content_sha256
  or i.actor is distinct from auth.uid() or not coalesce(public.has_firm_role(i.firm,array['owner','solicitor']::public.firm_role[]),false)
  or not exists(select from public.documents d where d.id=new.document_id and d.matter_id=i.matter and d.firm_id=i.firm and d.status<>'archived')
  or not exists(select from storage.objects o where o.id=i.object_id and o.name=new.storage_path and o.bucket_id='legal-documents'))
 then raise exception 'Import not cleared';end if;
 return new;
end $$;
create trigger enforce_intake before update of status on public.document_versions
 for each row when (old.status='uploading' and new.status='available') execute function private.enforce_intake();
revoke all on function private.enforce_intake() from public,anon,authenticated,service_role;
revoke all on function public.intake_prepare(uuid,uuid,uuid,text,bigint,text) from public,anon;
grant execute on function public.intake_prepare(uuid,uuid,uuid,text,bigint,text) to authenticated;
revoke all on function public.intake_claim(),public.intake_finish(uuid,text) from public,anon,authenticated;
grant execute on function public.intake_claim(),public.intake_finish(uuid,text) to service_role;
