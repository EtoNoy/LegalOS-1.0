begin;
do $$
declare f uuid:=md5('firm')::uuid; m uuid:=md5('matter')::uuid; item uuid;
 v uuid; r jsonb; job jsonb; verdict text;
begin
 if has_function_privilege('authenticated','public.intake_finish(uuid,text)','execute') or
 has_function_privilege('anon','public.intake_claim()','execute') or
 has_table_privilege('authenticated','private.intake','select') then raise exception 'Scanner exposed';end if;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 foreach verdict in array array['infected','mismatch','error','clean'] loop
  item:=gen_random_uuid();
  r:=public.intake_prepare(f,m,item,'proof.pdf',128,repeat('a',64));
  v:=(r->>'version')::uuid;
  if public.intake_prepare(f,m,item,'proof.pdf',128,repeat('a',64))->>'version'<>v::text then raise exception 'Duplicate';end if;
  begin
   perform public.intake_prepare(f,m,item,'proof.pdf',127,repeat('a',64));
   raise exception 'Changed retry accepted';
  exception when others then if sqlerrm<>'Unavailable' then raise;end if;end;
  insert into storage.objects(bucket_id,name) values('legal-documents',r->>'path');
  perform public.record_document_version_checksum(f,v,repeat('a',64));
  begin perform public.finalize_document_version(f,v);raise exception 'Published before scan';
  exception when others then if sqlerrm<>'Import not cleared' then raise;end if;end;
  job:=public.intake_claim();
  if job->>'path' is distinct from r->>'path' or public.intake_claim() is not null then raise exception 'Claim failed'; end if;
  if not public.intake_finish((job->>'lease')::uuid,verdict) or public.intake_finish((job->>'lease')::uuid,'clean') then raise exception 'Replay';end if;
  if verdict='clean' then
   update matters set is_restricted=true where id=m;
   begin perform public.finalize_document_version(f,v);raise exception 'Bypassed wall';
   exception when others then if sqlerrm not like '%restricted%' then raise;end if;end;
   update matters set is_restricted=false where id=m;
   perform public.finalize_document_version(f,v);
   if not exists(select from documents where current_version_id=v) then raise exception 'Not released';end if;
  else
   begin perform public.finalize_document_version(f,v);raise exception 'Published blocked file';
   exception when others then if sqlerrm<>'Import not cleared' then raise;end if;end;
  end if;
 end loop;
end $$;
-- Exercise the real authenticated Storage policies around a scanner lease.
select set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
set local role authenticated;
select
  set_config('legalos.intake_race.version', prepared.r->>'version', true),
  set_config('legalos.intake_race.path', prepared.r->>'path', true)
from (
  select public.intake_prepare(
    md5('firm')::uuid, md5('matter')::uuid, md5('managed-intake-race')::uuid,
    'race.pdf', 128, repeat('b',64)
  ) r
) prepared;
select set_config('storage.operation','storage.object.sign_upload_url',true);
do $$
begin
  begin
    insert into storage.objects(bucket_id,name)
    values ('legal-documents',current_setting('legalos.intake_race.path'));
    raise exception 'Signed upload URL creation was allowed';
  exception when insufficient_privilege then
    null;
  end;
end $$;
select set_config('storage.operation','storage.object.upload',true);
insert into storage.objects(bucket_id,name)
values ('legal-documents',current_setting('legalos.intake_race.path'));
do $$
begin
  perform set_config('storage.operation','storage.tus.upload.create',true);
  if not storage.allow_any_operation(array[
    'storage.object.upload','storage.tus.upload.create','storage.tus.upload.part'
  ]) then raise exception 'Authenticated TUS creation was blocked'; end if;
  perform set_config('storage.operation','storage.tus.upload.part',true);
  if not storage.allow_any_operation(array[
    'storage.object.upload','storage.tus.upload.create','storage.tus.upload.part'
  ]) then raise exception 'Authenticated TUS part was blocked'; end if;
  perform set_config('storage.operation','storage.object.upload',true);
end $$;
select public.record_document_version_checksum(
  md5('firm')::uuid,
  current_setting('legalos.intake_race.version')::uuid,
  repeat('b',64)
);
do $
begin
  perform set_config('storage.operation','storage.object.upload_update',true);
  update storage.objects
  set metadata = jsonb_build_object('race','pending-update')
  where bucket_id='legal-documents'
    and name=current_setting('legalos.intake_race.path');
  if not found then raise exception 'Pending managed upload unexpectedly blocked'; end if;
end $$;
reset role;

select set_config(
  'legalos.intake_race.stale_lease',
  (public.intake_claim()->>'lease'),
  true
);
do $$
begin
  if current_setting('legalos.intake_race.stale_lease',true) is null then
    raise exception 'Managed object was not claimed';
  end if;
end $$;

set local role authenticated;
do $$
begin
  update storage.objects
  set metadata = jsonb_build_object('race','replacement-during-scan')
  where bucket_id='legal-documents'
    and name=current_setting('legalos.intake_race.path');
  if found then raise exception 'Managed object remained writable during scan'; end if;
end $$;
reset role;

-- An expired worker lease can be reclaimed, but the stale worker is fenced out.
update private.intake
set due=now()-interval '1 second'
where version=current_setting('legalos.intake_race.version')::uuid;
select set_config(
  'legalos.intake_race.current_lease',
  (public.intake_claim()->>'lease'),
  true
);
do $$
begin
  if current_setting('legalos.intake_race.current_lease',true) is null
    or current_setting('legalos.intake_race.current_lease') =
       current_setting('legalos.intake_race.stale_lease') then
    raise exception 'Expired scan lease was not safely replaced';
  end if;
  if public.intake_finish(current_setting('legalos.intake_race.stale_lease')::uuid,'clean') then
    raise exception 'Stale scanner lease was accepted';
  end if;
  if not public.intake_finish(current_setting('legalos.intake_race.current_lease')::uuid,'clean') then
    raise exception 'Current scanner lease could not finish';
  end if;
end $$;

set local role authenticated;
do $$
begin
  update storage.objects
  set metadata = jsonb_build_object('race','replacement-after-clean')
  where bucket_id='legal-documents'
    and name=current_setting('legalos.intake_race.path');
  if found then raise exception 'Clean managed object remained writable'; end if;
end $$;
reset role;

select public.finalize_document_version(
  md5('firm')::uuid,
  current_setting('legalos.intake_race.version')::uuid
);
do $$
begin
  if not exists (
    select from public.documents
    where current_version_id=current_setting('legalos.intake_race.version')::uuid
  ) then raise exception 'Clean managed object was not released'; end if;
end $$;

rollback;
