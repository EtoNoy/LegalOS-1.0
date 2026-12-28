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
rollback;
