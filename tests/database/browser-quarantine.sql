begin;
insert into private.quarantine_firms(firm) values(md5('firm')::uuid);
do $$
declare
 f uuid:=md5('firm')::uuid; m uuid:=md5('matter')::uuid; v uuid; replacement public.document_versions; r jsonb; job jsonb; verdict text;
begin
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 if has_table_privilege('authenticated','private.quarantine_firms','insert') or
    has_function_privilege('authenticated','private.queue_browser_version()','execute') then
   raise exception 'Quarantine exposed';
 end if;
 foreach verdict in array array['infected','mismatch','clean'] loop
  r:=public.create_document_with_initial_version(f,'Test','Letters','draft',null,null,null,128,null,'{}','application/pdf','letter.pdf');
  v:=(r->>'version_id')::uuid;
  insert into storage.objects(bucket_id,name) values('legal-documents',r->>'storage_path');
  if public.intake_claim() is not null then raise exception 'Missing checksum'; end if;
  perform public.record_document_version_checksum(f,v,repeat('a',64));
  begin perform public.finalize_document_version(f,v);raise exception 'Early release';
  exception when others then if sqlerrm not like 'Security scan pending%' then raise;end if;end;
  job:=public.intake_claim();
  if job->>'path' is distinct from r->>'storage_path' or public.can_write_document_storage_object(r->>'storage_path') then
    raise exception 'Missing scanner fence';
  end if;
  if not public.intake_finish((job->>'lease')::uuid,verdict) then raise exception 'Finish failed';end if;
  if verdict='clean' then
   perform public.finalize_document_version(f,v);
  else
   begin perform public.finalize_document_version(f,v);raise exception 'Unsafe release';
   exception when others then if sqlerrm not like 'Security scan blocked%' then raise;end if;end;
  end if;
 end loop;
 select * into replacement from public.create_document_version(f,(r->>'id')::uuid,'second.pdf','application/pdf',128);
 insert into storage.objects(bucket_id,name) values('legal-documents',replacement.storage_path);
 perform public.record_document_version_checksum(f,replacement.id,repeat('b',64));
 job:=public.intake_claim();
 if job->>'path' is distinct from replacement.storage_path or not public.intake_finish((job->>'lease')::uuid,'clean') then
   raise exception 'Version not scanned';
 end if;
 delete from storage.objects where name=replacement.storage_path;
 insert into storage.objects(bucket_id,name) values('legal-documents',replacement.storage_path);
 begin perform public.finalize_document_version(f,replacement.id);raise exception 'Replaced object released';
 exception when others then if sqlerrm<>'Import not cleared' then raise;end if;end;
 if not exists(select from public.documents where id=replacement.document_id and current_version_id=v) then
   raise exception 'Held file superseded the original';
 end if;
 r:=public.intake_prepare(f,m,gen_random_uuid(),'managed.pdf',128,repeat('b',64));
 if not exists(select from private.intake where version=(r->>'version')::uuid and not browser and digest=repeat('b',64)) then
   raise exception 'Managed reservation not preserved';
 end if;
end $$;
rollback;
