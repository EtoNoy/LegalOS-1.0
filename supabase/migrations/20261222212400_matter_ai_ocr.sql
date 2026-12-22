-- Derived OCR provenance stays private and follows the same version lifecycle as text.
alter table private.ai_chunks add column is_ocr boolean not null default false
 check (not is_ocr or page_number is not null);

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
 insert into private.ai_chunks(document_id,ordinal,body,embedding,page_number,is_ocr)
 select j.document_id,pos+n,chunk->>'body',array(select jsonb_array_elements_text(chunk->'embedding')::real),
        case when is_pdf then (chunk->>'page')::int end,
        is_pdf and coalesce((chunk->>'ocr')::boolean,false)
 from jsonb_array_elements(_chunks) with ordinality items(chunk,n);
 update private.ai_jobs set state=case when more then 'queued' else 'ready' end,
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
 with candidates as materialized (
 select d.id,d.name,v.id version,v.version_number,c.ordinal,c.page_number,c.is_ocr,c.body,j.generation,%1$s as distance,
 ts_rank_cd(to_tsvector('english',c.body),plainto_tsquery('english',$4)) lexical
 from private.ai_chunks c join private.ai_jobs j on j.document_id=c.document_id
 join public.documents d on d.id=j.document_id and d.firm_id=j.firm_id and d.matter_id=j.matter_id
 left join public.document_versions v on v.id=j.version_id and v.document_id=d.id and v.firm_id=d.firm_id
 where j.firm_id=$1 and j.matter_id=$2 and j.state='ready' and d.status<>'archived'
 and d.current_version_id is not distinct from j.version_id
 and (j.version_id is null or (v.status='available' and v.storage_cleaned_at is null))
 and public.can_access_document(d.id,d.firm_id)
 order by %1$s limit 48
 ), ranked as (
 select *,row_number() over(partition by id order by distance-lexical,ordinal) as preference
 from candidates where distance<0.22 or lexical>0
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by preference,distance-lexical,id,ordinal),'[]'::jsonb)
 from (select * from ranked order by preference,distance-lexical,id,ordinal limit 8) r
 $q$,distance) into result using _firm,_matter,_query,_terms;
 perform public.record_matter_ai_access(_firm,_matter,array(select distinct (x->>'version')::uuid from jsonb_array_elements(result) x where x->>'version' is not null),'return');
 return result;
end $$;
