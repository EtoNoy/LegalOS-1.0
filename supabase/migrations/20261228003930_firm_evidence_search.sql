-- Only current, available file versions in matters accessible to the caller.
create function public.ai_firm_evidence(_firm uuid,_query real[],_terms text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; distance text; receipt record; words tsquery;
begin
 if auth.uid() is null or public.is_firm_member(_firm) is not true
 or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true
 or not exists(select from private.ai_firms where firm_id=_firm) then raise exception 'Unavailable';end if;
 if cardinality(_query) is distinct from 384 or _terms is null or length(_terms) not between 2 and 500
 then raise exception 'Invalid search';end if;
 -- Build an OR query from normalised words only. Never interpolate user text into SQL.
 select string_agg(quote_literal(word),' | ')::tsquery into words
 from unnest(tsvector_to_array(to_tsvector('english',_terms))) word;
 distance:=case when to_regtype('extensions.vector') is not null then
 'c.embedding::extensions.vector(384) operator(extensions.<=>) $2::extensions.vector(384)'
 else '1-(select sum(a*b) from unnest(c.embedding,$2) as u(a,b))' end;
 execute format($sql$
 with permitted as materialized (select id,title,firm_id from public.matters where firm_id=$1 and public.can_access_matter(id)),allowed as materialized (
  select d.id,d.name,d.matter_id,m.title as matter,v.id as version,v.version_number
  from private.ai_jobs j join public.documents d on d.id=j.document_id and d.firm_id=j.firm_id
    and d.matter_id=j.matter_id and d.current_version_id=j.version_id
  join permitted m on m.id=d.matter_id and m.firm_id=d.firm_id
  join public.document_versions v on v.id=j.version_id and v.document_id=d.id and v.firm_id=d.firm_id
  where j.firm_id=$1 and j.state='ready' and d.status<>'archived'
   and v.status='available' and v.storage_cleaned_at is null
   -- The final receipt checks can_access_document for every returned version.
 ), candidates as (
  (select c.document_id,c.ordinal from allowed a join private.ai_chunks c on a.id=c.document_id
   order by (%1$s)+0,c.document_id,c.ordinal limit 60)
  union
  (select c.document_id,c.ordinal from allowed a join private.ai_chunks c on a.id=c.document_id
   where to_tsvector('english',c.body) @@ $3
   order by ts_rank(to_tsvector('english',c.body),$3) desc,c.document_id,c.ordinal limit 60)
 ), scored as (
  select a.*,c.ordinal,c.body,c.page_number,c.is_ocr,%1$s as distance,
   coalesce(ts_rank(to_tsvector('english',c.body),$3),0) as lexical
  from candidates x join private.ai_chunks c using(document_id,ordinal) join allowed a on a.id=c.document_id
 ), ranked as (
  select *,row_number() over(partition by id order by distance-lexical,ordinal) pref
  from scored where distance<0.22 or lexical>0
 )
 select coalesce(jsonb_agg(to_jsonb(r)-'distance'-'lexical'-'pref' order by pref,distance-lexical,id,ordinal),'[]'::jsonb)
 from (select * from ranked order by pref,distance-lexical,id,ordinal limit 12) r
 $sql$,distance) into result using _firm,_query,words;
 for receipt in select (x->>'matter_id')::uuid as matter_id,array_agg(distinct (x->>'version')::uuid) as versions
   from jsonb_array_elements(result) x group by 1 order by 1 loop
  perform public.record_matter_ai_access(_firm,receipt.matter_id,receipt.versions,'return');
 end loop;
 return result;
end $$;
revoke all on function public.ai_firm_evidence(uuid,real[],text) from public,anon;
grant execute on function public.ai_firm_evidence(uuid,real[],text) to authenticated;

-- The initial backfill accepts a null document. Publication always has the exact row.
-- Avoid the optional whole-index join for every completed job.
create or replace function private.publish_ready_edges() returns trigger language plpgsql set search_path='' as $$
begin
 if new.version_id is not null then
  insert into private.ai_edges(firm_id,matter_id,document_id,version_id,generation,ordinal,position_in_chunk,page,claim)
  select new.firm_id,new.matter_id,new.document_id,new.version_id,new.generation,c.ordinal,x.n,c.page_number,x.claim
  from private.ai_chunks c cross join lateral jsonb_array_elements(c.claims) with ordinality x(claim,n)
  where c.document_id=new.document_id and not c.is_ocr
  on conflict(generation,ordinal,position_in_chunk) do nothing;
 end if;
 return new;
end $$;
