-- Persist progress with the same atomic, lease-checked writes as the excerpts.
alter table private.ai_chunks
 drop constraint ai_chunks_page_number_check,
 add constraint ai_chunks_page_number_check check(page_number between 1 and 200),
 add column page_end boolean not null default false check (not page_end or page_number is not null);

create or replace function public.ai_claim(_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j private.ai_jobs; payload jsonb;
begin
 update private.ai_jobs set ticket=null,lease=gen_random_uuid(),state='running',due=now()+interval '3 minutes'
 where ticket=_ticket and state='sent' and due>now() returning * into j;
 if not found then return null; end if;
 select jsonb_build_object('offset',(select count(*) from private.ai_chunks where document_id=j.document_id),'lease',j.lease,
 'pdfPage',coalesce(last_part.page_number + last_part.page_end::int,1),
 'pageOffset',case when last_part.page_end then 0 else
 (select count(*) from private.ai_chunks x where x.document_id=j.document_id and x.page_number=last_part.page_number) end,'firm',d.firm_id,'doc',d.id,'path',v.storage_path,
 'version',v.id,'size',v.file_size,'digest',v.content_sha256,'filename',v.original_filename,
 'description',case when j.version_id is null then d.description end)
 into payload from public.documents d left join public.document_versions v on v.id=j.version_id
 and v.document_id=d.id and v.firm_id=d.firm_id and v.status='available' and v.storage_cleaned_at is null
 left join lateral (select c.page_number,c.page_end from private.ai_chunks c
 where c.document_id=j.document_id order by ordinal desc limit 1) last_part on true
 where d.id=j.document_id and d.firm_id=j.firm_id and d.matter_id=j.matter_id and d.status<>'archived'
 and d.current_version_id is not distinct from j.version_id and (j.version_id is null or v.id is not null);
 return payload;
end $$;

create or replace function public.ai_finish(_lease uuid,_chunks jsonb,_failure text) returns boolean
language plpgsql security definer set search_path='' as $$
declare j private.ai_jobs; pos int:=0; more boolean:=false; is_pdf boolean:=false;
begin
 select * into j from private.ai_jobs where lease=_lease;
 if not found then return false; end if;
 perform 1 from public.documents where id=j.document_id and firm_id=j.firm_id and matter_id=j.matter_id
 and current_version_id is not distinct from j.version_id and status<>'archived' for share;
 if not found then return false; end if;
 perform 1 from public.matters where id=j.matter_id and firm_id=j.firm_id for share;
 if not found then return false; end if;
 if j.version_id is not null then
  select original_filename ~* '[.]pdf$' into is_pdf from public.document_versions where id=j.version_id and document_id=j.document_id and firm_id=j.firm_id
  and status='available' and storage_cleaned_at is null for share;
  if not found then return false; end if;
 end if;
 select * into j from private.ai_jobs where lease=_lease and state='running' and due>now() for update;
 if not found then return false; end if;
 if _failure is not null then
  update private.ai_jobs set lease=null,state=case when attempts>=3 or _failure in ('unsupported','empty','too_large','path','format','digest') then 'failed' else 'queued' end,
   failure=case when _failure in ('unsupported','empty','too_large','path','format','digest','storage','extraction','embedding') then _failure else 'processing' end,due=now()+interval '1 minute'*attempts
   where document_id=j.document_id;
  return true;
 end if;
 if jsonb_typeof(_chunks)='object' then
   pos:=(_chunks->>'offset')::int;
   more:=(_chunks->>'more')::boolean;
   _chunks:=_chunks->'parts';
 end if;
 if pos is distinct from (select count(*) from private.ai_chunks where document_id=j.document_id)
   or more is null or pos+jsonb_array_length(_chunks)>512 then raise exception 'Invalid batch';end if;
 if _chunks is null or jsonb_typeof(_chunks)<>'array' or jsonb_array_length(_chunks) not between 1 and 32 then raise exception 'Invalid chunks';end if;
 insert into private.ai_chunks(document_id,ordinal,body,embedding,page_number,is_ocr,page_end)
 select j.document_id,pos+n,chunk->>'body',array(select jsonb_array_elements_text(chunk->'embedding')::real),
        case when is_pdf then (chunk->>'page')::int end,
        is_pdf and coalesce((chunk->>'ocr')::boolean,false),
        is_pdf and coalesce((chunk->>'pageEnd')::boolean,false)
 from jsonb_array_elements(_chunks) with ordinality items(chunk,n);
 update private.ai_jobs set state=case when more then 'queued' else 'ready' end,
   attempts=case when more then 0 else attempts end,due=now(),lease=null,failure=null where document_id=j.document_id;
 return true;
end $$;
