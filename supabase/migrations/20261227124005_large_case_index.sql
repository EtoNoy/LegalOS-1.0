-- Persist progress with the same atomic, lease-checked writes as the excerpts.
alter table private.ai_chunks
 drop constraint ai_chunks_page_number_check,
 add constraint ai_chunks_page_number_check check(page_number between 1 and 8000);

alter table private.ai_jobs add column batch_backoff int not null default 0 check(batch_backoff between 0 and 2),
 add column pdf_total int check(pdf_total between 1 and 8000),
 add column pdf_next int check(pdf_next between 1 and 8001),
 add column unreadable int[] not null default '{}';
create index ai_page_resume on private.ai_chunks(document_id,page_number);
create index ai_lexical on private.ai_chunks using gin(to_tsvector('english',body));

create or replace function public.ai_claim(_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j private.ai_jobs; payload jsonb;
begin
 update private.ai_jobs set ticket=null,lease=gen_random_uuid(),state='running',due=now()+interval '3 minutes'
 where ticket=_ticket and state='sent' and due>now() returning * into j;
 if not found then return null; end if;
 select jsonb_build_object('offset',(select coalesce(max(ordinal),0) from private.ai_chunks where document_id=j.document_id),'lease',j.lease,'attempt',least(3,j.attempts+j.batch_backoff),
 'pdfPage',coalesce(j.pdf_next,last_part.page_number + last_part.page_end::int,1),
 'pageOffset',case when j.pdf_next>last_part.page_number or last_part.page_end then 0 else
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
 total int; cursor_page int; gap int; part jsonb;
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
   total:=(_chunks->>'total')::int;
   gap:=(_chunks->>'gap')::int;
   pos:=(_chunks->>'offset')::int;
   more:=(_chunks->>'more')::boolean;
   _chunks:=_chunks->'parts';
 end if;
 if pos is distinct from (select coalesce(max(ordinal),0) from private.ai_chunks where document_id=j.document_id)
   or more is null or pos+jsonb_array_length(_chunks)>(case when is_pdf then 64000 else 512 end) then raise exception 'Invalid batch';end if;
 if _chunks is null or jsonb_typeof(_chunks)<>'array' or jsonb_array_length(_chunks) not between 0 and 32 then raise exception 'Invalid chunks';end if;
 if (jsonb_array_length(_chunks)=0) is distinct from (gap is not null) then raise exception 'Invalid gap'; end if;
 if total is not null then
  if not is_pdf or total not between 1 and 8000 or j.pdf_total<>total then raise exception 'Invalid PDF'; end if;
  select coalesce(j.pdf_next,(select page_number+page_end::int from private.ai_chunks
    where document_id=j.document_id order by ordinal desc limit 1),1) into cursor_page;
  if gap is not null then
   if gap<>cursor_page or exists(select from private.ai_chunks where document_id=j.document_id and page_number=gap)
    then raise exception 'Invalid gap page'; end if;
   cursor_page:=cursor_page+1;
  end if;
  for part in select value from jsonb_array_elements(_chunks) loop
   if (part->>'page')::int is distinct from cursor_page or cursor_page>total or part->>'pageEnd' is null
    then raise exception 'Invalid page sequence'; end if;
   cursor_page:=cursor_page+(part->>'pageEnd')::boolean::int;
  end loop;
  if more is distinct from (cursor_page<=total) or cursor_page>total+1 or (more and pos+jsonb_array_length(_chunks)>=64000)
    then raise exception 'Invalid continuation'; end if;
 elsif gap is not null or j.pdf_total is not null then raise exception 'Missing total'; end if;
 insert into private.ai_chunks(document_id,ordinal,body,embedding,page_number,is_ocr,page_end)
 select j.document_id,pos+n,chunk->>'body',array(select jsonb_array_elements_text(chunk->'embedding')::real),
        case when is_pdf then (chunk->>'page')::int end,
        is_pdf and coalesce((chunk->>'ocr')::boolean,false),
        is_pdf and coalesce((chunk->>'pageEnd')::boolean,false)
 from jsonb_array_elements(_chunks) with ordinality items(chunk,n);
 update private.ai_jobs set batch_backoff=least(2,j.batch_backoff+greatest(0,j.attempts-1)),pdf_total=total,pdf_next=cursor_page,
   unreadable=case when gap is null then unreadable else array_append(unreadable,gap) end,
   state=case when more then 'queued' when pos+jsonb_array_length(_chunks)=0 then 'failed' else 'ready' end,
   attempts=case when more then 0 else attempts end,due=now(),lease=null,failure=null where document_id=j.document_id;
 return true;
end $$;

create or replace function public.ai_match(_firm uuid,_matter uuid,_query real[],_terms text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; distance text;
begin
 if auth.uid() is null or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true
 or public.is_firm_member(_firm) is not true or public.can_access_matter(_matter) is not true
 or not exists(select from public.matters where id=_matter and firm_id=_firm)
 then raise exception 'Unavailable';end if;
 if cardinality(_query) is distinct from 384 or length(_terms)>500 then raise exception 'Invalid query';end if;
 distance:=case when to_regtype('extensions.vector') is not null then
 'c.embedding::extensions.vector(384) operator(extensions.<=>) $3::extensions.vector(384)'
 else '1-(select sum(a*b) from unnest(c.embedding,$3) as u(a,b))' end;
 execute format($q$
 with allowed as materialized (
 select d.id,d.name,v.id version,v.version_number,j.generation
 from private.ai_jobs j
 join public.documents d on d.id=j.document_id and d.firm_id=j.firm_id and d.matter_id=j.matter_id
 left join public.document_versions v on v.id=j.version_id and v.document_id=d.id and v.firm_id=d.firm_id
 where j.firm_id=$1 and j.matter_id=$2 and j.state='ready' and d.status<>'archived'
 and d.current_version_id is not distinct from j.version_id
 and (j.version_id is null or (v.status='available' and v.storage_cleaned_at is null))
 and public.can_access_document(d.id,d.firm_id)
 ), hits as (
 (select c.document_id,c.ordinal from allowed a join private.ai_chunks c on c.document_id=a.id
 order by %1$s,c.document_id,c.ordinal limit 48)
 union
 (select c.document_id,c.ordinal from allowed a join private.ai_chunks c on c.document_id=a.id
 where to_tsvector('english',c.body) @@ plainto_tsquery('english',$4)
 order by ts_rank_cd(to_tsvector('english',c.body),plainto_tsquery('english',$4)) desc,c.document_id,c.ordinal limit 48)
 ), candidates as materialized (
 select a.*,c.ordinal,c.page_number,c.is_ocr,c.body,%1$s as distance,
 ts_rank_cd(to_tsvector('english',c.body),plainto_tsquery('english',$4)) lexical
 from hits h join allowed a on a.id=h.document_id join private.ai_chunks c using(document_id,ordinal)
 ), ranked as (
 select *,row_number() over(partition by id order by (lexical>0) desc,distance-lexical,ordinal) as preference
 from candidates where distance<0.22 or lexical>0
 )
 select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('opening',
 case when r.version is not null and (o.opening_type is not null or o.opening_reference ~ '[0-9]')
 then jsonb_build_object('kind',o.opening_type,'reference',case when o.opening_reference ~ '[0-9]' then o.opening_reference end,
 'page',o.page_number,'ocr',o.is_ocr) end) order by preference,(lexical>0) desc,distance-lexical,r.id,r.ordinal),'[]'::jsonb)
 from (select * from ranked order by preference,(lexical>0) desc,distance-lexical,id,ordinal limit 8) r
 left join private.ai_chunks o on o.document_id=r.id and o.ordinal=1
 $q$,distance) into result using _firm,_matter,_query,_terms;
 perform public.record_matter_ai_access(_firm,_matter,array(select distinct (x->>'version')::uuid from jsonb_array_elements(result) x where x->>'version' is not null),'return');
 return result;
end $$;

create or replace function public.ai_coverage(_firm uuid,_matter uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true
 or public.is_firm_member(_firm) is not true or public.can_access_matter(_matter) is not true
 or not exists(select from public.matters where id=_matter and firm_id=_firm) then raise exception 'Unavailable'; end if;
 return (select jsonb_build_object('total',count(*),
 'pages',coalesce(sum(j.pdf_total),0),'processed',coalesce(sum(j.pdf_next-1),0),
 'missing',coalesce((jsonb_agg(jsonb_build_object('name',d.name,'pages',j.unreadable[1:20],'count',cardinality(j.unreadable)) order by d.id) filter(where cardinality(j.unreadable)>0)),'[]'::jsonb),
 'gaps',coalesce(sum(cardinality(j.unreadable)),0),'ready',count(*) filter(where j.state='ready'),
 'pending',count(*) filter(where j.state in ('queued','sent','running')),'failed',count(*) filter(where j.state='failed'))
 from public.documents d left join private.ai_jobs j on j.document_id=d.id and j.firm_id=d.firm_id and j.matter_id=d.matter_id
 and j.version_id is not distinct from d.current_version_id
 where d.firm_id=_firm and d.matter_id=_matter and d.status<>'archived' and public.can_access_document(d.id,d.firm_id));
end $$;
