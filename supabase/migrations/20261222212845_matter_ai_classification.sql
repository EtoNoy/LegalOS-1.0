-- Bounded, deterministic suggestions from the opening excerpt. Recomputed on reindex.
-- Never overwrite a filed document's category or expose opening text to the model.
alter table private.ai_chunks
 add column opening_type text generated always as (
  case when ordinal=1 then (regexp_match(body,
    $re$^(?:synthetic[[:space:]]+)?(witness statement|statement of claim|affidavit|statutory declaration|attendance note|file note|court order|notice of hearing|tax invoice|invoice|medical report|police report|contract of sale|letter of demand)\M(?=[[:space:]]*(?:$|[:#–—-]|of\M|no\.|number\M|[a-z]{0,5}[-/]?[0-9]|reference:|date:|case:|interview\M))$re$,'i'))[1] end
 ) stored,
 add column opening_reference text generated always as (
  case when ordinal=1 then (regexp_match(body,
    $re$\m(?:reference|case (?:number|no\.?)|file (?:number|no\.?)|invoice (?:number|no\.?)|claim (?:number|no\.?))[[:space:]]*[:#][[:space:]]*([a-z0-9][a-z0-9_/-]{0,39})(?=[[:space:]]|$|[,;])$re$,'i'))[1] end
 ) stored;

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
 select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('opening',
 case when r.version is not null and (o.opening_type is not null or o.opening_reference ~ '[0-9]')
 then jsonb_build_object('kind',o.opening_type,'reference',case when o.opening_reference ~ '[0-9]' then o.opening_reference end,
 'page',o.page_number,'ocr',o.is_ocr) end) order by preference,distance-lexical,r.id,r.ordinal),'[]'::jsonb)
 from (select * from ranked order by preference,distance-lexical,id,ordinal limit 8) r
 left join private.ai_chunks o on o.document_id=r.id and o.ordinal=1
 $q$,distance) into result using _firm,_matter,_query,_terms;
 perform public.record_matter_ai_access(_firm,_matter,array(select distinct (x->>'version')::uuid from jsonb_array_elements(result) x where x->>'version' is not null),'return');
 return result;
end $$;
