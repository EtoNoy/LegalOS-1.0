begin;
insert into private.ai_firms values(md5('firm')::uuid);
insert into public.documents(id,firm_id,matter_id,name,description)
values(md5('source')::uuid,md5('firm')::uuid,md5('matter')::uuid,'Source','Original interview');
do $$
declare f uuid:=md5('firm')::uuid; m uuid:=md5('matter')::uuid; edge_id uuid; token uuid:=gen_random_uuid(); work jsonb; q real[]:=array_fill(0.0::real,array[384]); payload jsonb;
begin
 q[1]:=1;
 update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('source')::uuid;
 work:=public.ai_claim(token);
 if work->>'description' is distinct from 'Original interview' or public.ai_claim(token) is not null then raise exception 'ticket reuse'; end if;
 update documents set description='Revised interview' where id=md5('source')::uuid;
 payload:=jsonb_build_array(jsonb_build_object('body','Revised interview','embedding',q));
 if public.ai_finish((work->>'lease')::uuid,payload,null) then raise exception 'stale result'; end if;
 update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('source')::uuid;
 work:=public.ai_claim(token);
 if not public.ai_finish((work->>'lease')::uuid,jsonb_build_object('parts',payload,'offset',0,'more',true),null) then raise exception 'batch rejected';end if;
 if jsonb_array_length(public.ai_match(md5('firm')::uuid,md5('matter')::uuid,q,'interview'))<>0 then raise exception 'partial publication';end if;
 update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('source')::uuid;
 work:=public.ai_claim(token);
 if (work->>'offset')::int is distinct from 1 then raise exception 'lost offset';end if;
 payload:=jsonb_build_object('parts',payload,'offset',1,'more',false);
 if not public.ai_finish((work->>'lease')::uuid,payload,null) or public.ai_finish((work->>'lease')::uuid,payload,null) then raise exception 'completion'; end if;
 if public.ai_match(md5('firm')::uuid,md5('matter')::uuid,q,'interview')->0->>'body' is distinct from 'Revised interview' then raise exception 'retrieval';end if;
 if public.ai_matter_snapshot(md5('firm')::uuid,md5('matter')::uuid)->'parts'<>'[]'::jsonb then raise exception 'Included register text';end if;
 update matters set is_restricted=true where id=md5('matter')::uuid;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 begin
  perform public.ai_matter_snapshot(md5('firm')::uuid,md5('matter')::uuid);
  raise exception 'Snapshot crossed wall';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 begin
  perform public.ai_match(md5('firm')::uuid,md5('matter')::uuid,q,'interview');
  raise exception 'Access bypass';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise; end if;end;
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 update documents set status='archived' where id=md5('source')::uuid;
 if exists(select from private.ai_chunks) or exists(select from private.ai_jobs) then raise exception 'archive retained chunks';end if;
 insert into document_versions(firm_id,document_id,version_number,storage_path,original_filename,uploaded_by,status,content_sha256,file_size)
 select firm_id,id,5,firm_id||'/'||id||'/5.pdf','Revision.pdf',auth.uid(),'available',repeat('a',64),12 from documents where id=md5('doc')::uuid;
 update documents set current_version_id=(select id from document_versions where version_number=5) where id=md5('doc')::uuid;
 if not exists(select from private.ai_jobs where document_id=md5('doc')::uuid and state='queued' and version_id is not null) then raise exception 'version did not enqueue';end if;
 if public.ai_coverage(md5('firm')::uuid,md5('matter')::uuid)->>'pending' is distinct from '1' then raise exception 'missing pending';end if;
 update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('doc')::uuid;
 work:=public.ai_claim(token);
 payload:=jsonb_build_array(jsonb_build_object('body','Witness statement Reference: TEST-420 Hearing notice','embedding',q,'page',8001,'ocr',true));
 begin
  perform public.ai_finish((work->>'lease')::uuid,payload,null);
  raise exception 'invalid page accepted';
 exception when check_violation then null; end;
 payload:=jsonb_set(payload,'{0,page}','3');
 if not public.ai_finish((work->>'lease')::uuid,payload,null) then raise exception 'page completion';end if;
 if public.ai_match(md5('firm')::uuid,md5('matter')::uuid,q,'hearing')->0->>'page_number' is distinct from '3' then raise exception 'page citation';end if;
 if public.ai_match(md5('firm')::uuid,md5('matter')::uuid,q,'hearing')->0->>'is_ocr' is distinct from 'true' then raise exception 'lost OCR flag';end if;
 if public.ai_match(md5('firm')::uuid,md5('matter')::uuid,q,'hearing')->0->'opening' is distinct from
 '{"kind":"Witness statement","reference":"TEST-420","page":3,"ocr":true}'::jsonb then raise exception 'opening metadata';end if;
 perform private.ai_refresh(md5('doc')::uuid);
 for i in 0..2 loop
  update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('doc')::uuid;
  work:=public.ai_claim(token);
  if (work->>'pdfPage')::int is distinct from (case when i=2 then 2 else 1 end)
   or (work->>'pageOffset')::int is distinct from (i%2) then raise exception 'wrong PDF resume position';end if;
  payload:=jsonb_build_array(jsonb_build_object('body','Page continuation','embedding',q,'page',work->'pdfPage','pageEnd',i>0));
  if not public.ai_finish((work->>'lease')::uuid,jsonb_build_object('parts',payload,'offset',i,'more',i<2),null) then raise exception 'PDF resume failed'; end if;
 end loop;
 perform private.ai_refresh(md5('doc')::uuid);
 for i in 0..1 loop
  token:=gen_random_uuid();
  update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('doc')::uuid;
  work:=public.ai_claim(token);
  if (work->>'pdfPage')::int is distinct from 2*i+1 or (work->>'pageOffset')::int is distinct from 0
    then raise exception 'wrong paired PDF cursor';end if;
  payload:=jsonb_build_array(
    jsonb_build_object('body','First excerpt','embedding',q,'page',2*i+1,'pageEnd',true),
    jsonb_build_object('body','Second excerpt','embedding',q,'page',2*i+2,'pageEnd',true));
  if not public.ai_finish((work->>'lease')::uuid,jsonb_build_object('parts',payload,'offset',2*i,'more',i=0),null)
    then raise exception 'Paired PDF resume failed';end if;
 end loop;
 -- Exercise the entire hosted PDF cursor range and keep partial versions private.
 perform private.ai_refresh(md5('doc')::uuid);
 for i in 0..499 loop
  token:=gen_random_uuid();
  update private.ai_jobs set attempts=case when i=0 then 2 else 1 end,state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('doc')::uuid;
  work:=public.ai_claim(token);
  if i=1 and work->'segment'->>0 is distinct from 'Routine' then raise exception 'Lost cached text';end if;
  if i=2 and work->>'segment' is not null then raise exception 'Segment did not expire';end if;
  if (work->>'pdfPage')::int is distinct from i*16+1 then raise exception 'Wrong cursor';end if;
  if work->>'attempt' is distinct from '2' then raise exception 'Forgot batch backoff';end if;
  select jsonb_agg(jsonb_build_object('body',case when n=8000 then 'Kestrel993' else 'Routine' end,
   'embedding',case when n=8000 then array_fill(0.05::real,array[384]) else q end,'page',n,'pageEnd',true,'ocr',n=8000) order by n)
   into payload from generate_series(i*16+1,i*16+16) n;
  if not public.ai_finish((work->>'lease')::uuid,jsonb_build_object('parts',payload,'offset',i*16,'segment',case when i=0 then array_fill('Routine'::text,array[32]) end,'more',i<499,'total',8000),null)
   then raise exception 'Rejected large batch';end if;
 end loop;
 if public.ai_match(f,m,q,'page 8000')->0->>'page_number' is distinct from '8000' or
    public.ai_match(f,m,q,'page 8001')<>'[]'::jsonb then raise exception 'Page targeting';end if;
 if public.ai_match(f,m,q,'Kestrel993')->0->>'page_number' is distinct from '8000' then raise exception 'Lost lexical result'; end if;
 if public.ai_match(f,m,array_fill(0.05::real,array[384]),'unrelated')->0->>'page_number' is distinct from '8000' then raise exception 'Lost vector result'; end if;
 perform private.ai_refresh(md5('doc')::uuid);
 update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('doc')::uuid;
 work:=public.ai_claim(token);
 perform public.ai_finish((work->>'lease')::uuid,'{"total":2,"more":true,"offset":0,"gap":1,"parts":[]}',null);
 update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute' where document_id=md5('doc')::uuid;
 work:=public.ai_claim(token);
 if work->>'pdfPage' is distinct from '2' or public.ai_coverage(f,m)->>'gaps' is distinct from '1' then raise exception 'Lost gap';end if;
 begin
  perform public.ai_finish((work->>'lease')::uuid,'{"total":2,"more":false,"offset":0,"gap":1,"parts":[]}',null);
  raise exception 'Skipped page accepted';
 exception when others then if sqlerrm<>'Invalid gap page' then raise; end if; end;
 perform private.ai_refresh(md5('doc')::uuid);
 for i in 1..200 loop
  token:=gen_random_uuid();
  update private.ai_jobs set state='sent',ticket=token,due=now()+interval '1 minute'
   where document_id=md5('doc')::uuid and state='queued';
  work:=public.ai_claim(token);
  if (work->>'pdfPage')::int is distinct from i or (work->>'offset')::int is distinct from i-1
   or (work->>'pageOffset')::int is distinct from 0 then raise exception 'Bad cursor at page %',i; end if;
  payload:=jsonb_build_array(jsonb_build_object('body',case when i=2 then 'Alice Smith represents Casey Jones.' else 'Witness statement page '||i end,'embedding',q,'page',i,'pageEnd',true,'ocr',i in (4,22,51,200)));
  if public.ai_finish((work->>'lease')::uuid,jsonb_build_object('parts',payload,'offset',i-1,'more',i<200),null)
   is not true then raise exception 'Batch failed at page %',i; end if;
  if i=199 and public.ai_matter_snapshot(md5('firm')::uuid,md5('matter')::uuid)->'parts'<>'[]'::jsonb then raise exception 'Partial snapshot';end if;
  if i=199 and jsonb_array_length(public.ai_match(md5('firm')::uuid,md5('matter')::uuid,q,'Witness'))<>0
   then raise exception 'Partial PDF published'; end if;
 end loop;
 if (select count(distinct page_number) from private.ai_chunks where document_id=md5('doc')::uuid)<>200
  or not exists(select from private.ai_jobs where document_id=md5('doc')::uuid and state='ready')
  or not exists(select from private.ai_chunks where document_id=md5('doc')::uuid and page_number=200 and is_ocr)
  then raise exception 'Full PDF did not publish'; end if;
 payload:=public.ai_firm_evidence(f,q,'Alice');
 if payload->0->>'page_number' is distinct from '2' or payload->0 ? 'embedding' then raise exception 'Incorrect global result';end if;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 if public.ai_firm_evidence(f,q,'Alice')<>'[]'::jsonb then raise exception 'Global wall leak';end if;
 perform set_config('request.jwt.claim.sub',md5('3')::uuid::text,true);
 begin perform public.ai_firm_evidence(f,q,'Alice'); raise exception 'Cross firm result'; exception when others then if sqlerrm<>'Unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 payload:=public.ai_matter_snapshot(md5('firm')::uuid,md5('matter')::uuid);
 if jsonb_array_length(payload->'parts')<>200 or payload->'parts'->199->>'body' is distinct from 'Witness statement page 200'
    or payload->'parts'->199->>'is_ocr' is distinct from 'true' or payload->'parts'->0 ? 'embedding' then raise exception 'Incomplete or unsafe snapshot';end if;
 update matters set is_restricted=false where id=m;
 declare t uuid:=gen_random_uuid(); r jsonb:=payload->'parts'->0; v uuid:=(r->>'version')::uuid; g uuid:=(r->>'generation')::uuid; a uuid:=md5('2')::uuid;
 begin
 for i in 1..2 loop
 perform public.evidence_task_create(f,m,t,v,g,1,'Review exhibit',a,null);
 end loop;
 if (public.evidence_task_links(f,array[t])->t::text->>'page') is distinct from '1' then raise exception 'Missing locator';end if;
 for n in 1..4 loop
 begin
 perform public.evidence_task_create(f,m,gen_random_uuid(),v,case when n=1 then gen_random_uuid() else g end,case when n=2 then 4 else 1 end,'Check',case when n=3 then gen_random_uuid() else a end,null);
 if n<>4 then raise exception 'Unsafe evidence link';end if;
 exception when raise_exception then if sqlerrm<>'Unavailable' or n=4 then raise;end if;end;
 end loop;
 update public.matters set is_restricted=true where id=m;
 perform set_config('request.jwt.claim.sub',a::text,true);
 if public.evidence_task_links(f,array[t])<>'{}' then raise exception 'Wall disclosure';end if;
 begin perform public.evidence_task_create(f,m,gen_random_uuid(),v,g,1,'Check',a,null);raise exception 'Wall bypass';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 update public.matters set is_restricted=false where id=m;
 end;
 payload:=public.ai_graph(f,m,false,0,'represents');
 edge_id:=(payload->'edges'->0->>'id')::uuid;
 if edge_id is null or payload->>'canReview'<>'false' then raise exception 'Owner projection %',payload;end if;
 begin
  perform public.ai_decide(f,m,edge_id,0,'approved',null);
  raise exception 'Owner verified';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 if public.ai_decide(f,m,edge_id,0,'approved',null)<>1 then raise exception 'Missing review';end if;
 begin
  perform public.ai_decide(f,m,edge_id,0,'rejected',null);
  raise exception 'Concurrent overwrite';
 exception when raise_exception then if sqlerrm<>'Review changed' then raise;end if;end;
 begin
  perform public.ai_decide(f,m,edge_id,1,'corrected','   ');
  raise exception 'Blank correction';
 exception when raise_exception then if sqlerrm<>'Invalid correction' then raise;end if;end;
 perform public.ai_decide(f,m,edge_id,1,'rejected',null);
 perform public.ai_decide(f,m,edge_id,2,'corrected','Kelly Smith');
 payload:=public.ai_graph(f,m,false,0,'Kelly Smith');
 if payload->'edges'->0->'decisions'->0->>'revision' is distinct from '3' then raise exception 'Correction missing';end if;
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 update matters set is_restricted=true where id=m;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 begin
  perform public.ai_graph(f,m,true,0,'');
  raise exception 'Wall bypassed';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 update matters set is_restricted=false where id=m;
 update private.ai_chunks set body=E'Witness: Alex Lee\nAlice Smith represents Alex Lee.\nAlex Lee may employ Kelly Jones.'
 where document_id=md5('doc')::uuid and ordinal=1;
 payload:=public.ai_matter_snapshot(md5('firm')::uuid,md5('matter')::uuid)->'parts'->0->'claims';
 if jsonb_array_length(payload) is distinct from 2 or payload->0->>'object' is distinct from 'Alex Lee'
 or payload->1->>'subject' is distinct from 'Alice Smith' or payload->1->>'predicate' is distinct from 'represents'
 then raise exception 'Bad facts or relationships %',payload;end if;
 update private.ai_chunks set is_ocr=true where document_id=md5('doc')::uuid and ordinal=1;
 if exists(select from private.ai_chunks where ordinal=1 and claims<>'[]') then raise exception 'OCR claims';end if;
 update private.ai_chunks set is_ocr=false,body='Exhibit: recording' where document_id=md5('doc')::uuid and ordinal=1;
 if (select claims->0->>'object' from private.ai_chunks where ordinal=1) is distinct from 'recording'
 or has_function_privilege('authenticated','private.ai_claims_v1(text,boolean)','execute') then raise exception 'Replacement or access';end if;
 begin
  perform public.ai_matter_snapshot(md5('other')::uuid,md5('matter')::uuid);
  raise exception 'Snapshot crossed firm';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise; end if;end;
 update documents set current_version_id=(select id from document_versions where version_number=1) where id=md5('doc')::uuid;
 if public.ai_matter_snapshot(md5('firm')::uuid,md5('matter')::uuid)->'parts'<>'[]'::jsonb then raise exception 'Stale snapshot';end if;
 if exists(select from private.ai_jobs) then raise exception 'Stale digest retained';end if;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 if public.ai_graph(f,m,false,0,'')->'edges'<>'[]'::jsonb then raise exception 'Stale graph';end if;
 payload:=public.ai_graph(f,m,true,0,'Kelly Smith')->'edges'->0;
 if payload->>'retired' is null or payload->>'live' is distinct from 'false' or jsonb_array_length(payload->'decisions') is distinct from 3 then raise exception 'Lost history %',payload;end if;
 begin
  perform public.ai_decide(f,m,edge_id,3,'approved',null);
  raise exception 'Retired evidence reviewed';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 if has_table_privilege('authenticated','private.ai_edges','select') or has_table_privilege('authenticated','private.ai_decisions','insert') then raise exception 'direct graph access';end if;
 if has_function_privilege('authenticated','public.ai_claim(uuid)','execute') or has_table_privilege('authenticated','private.ai_chunks','select') then raise exception 'worker privileges';end if;
end $$;
rollback;
