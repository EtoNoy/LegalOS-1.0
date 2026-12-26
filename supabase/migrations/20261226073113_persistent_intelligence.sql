-- Materialise attributed claims on the private source row. The job owns its
-- version and generation. Replacing a job cascades through its excerpts.
create function private.ai_claims_v1(body text,ocr boolean) returns jsonb
language sql immutable set search_path='' as $$
  with lines as (
    select btrim(line,E' \t') as quote,n
    from regexp_split_to_table(body,E'[\r\n]+') with ordinality t(line,n)
    where ocr is false
  ), parsed as (
    select quote,n,
      regexp_match(quote,'^(witness(?: statement of)?|officer|informant|accused|defendant|complainant|solicitor|charge|allegation|exhibit|location|evidence|disclosure required|outstanding disclosure|hearing date|invoice number)[[:blank:]]*[:–-][[:blank:]]*(.{1,240})$','i') f,
      regexp_match(quote,'^([A-Z][[:alpha:]''-]+ [A-Z][[:alpha:]''-]+) (represents|employs|supervises|interviewed|is counsel for|is the solicitor for) ([A-Z][[:alpha:]''-]+ [A-Z][[:alpha:]''-]+)[.]?$') r
    from lines
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'subject',r[1],'predicate',coalesce(r[2],lower(f[1])),
    'object',coalesce(r[3],f[2]),'quote',quote) order by n),'[]'::jsonb)
  from parsed where f is not null or r is not null
$$;
revoke all on function private.ai_claims_v1(text,boolean) from public,anon,authenticated;
alter table private.ai_chunks add column claims jsonb
  generated always as (private.ai_claims_v1(body,is_ocr)) stored;

-- One bounded snapshot of published file text. Never expose embeddings,
-- storage paths, register-only descriptions or partial processing results.
create or replace function public.ai_matter_snapshot(_firm uuid,_matter uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  versions uuid[];
begin
  perform public.record_matter_ai_access(_firm,_matter,'{}'::uuid[],'read');
  with eligible as materialized (
    select d.id,d.name,j.version_id,v.version_number,j.generation,d.updated_at
    from private.ai_jobs j
    join public.documents d on d.id=j.document_id and d.firm_id=j.firm_id
      and d.matter_id=j.matter_id and d.current_version_id=j.version_id
    join public.document_versions v on v.id=j.version_id and v.document_id=d.id
      and v.firm_id=d.firm_id
    where j.firm_id=_firm and j.matter_id=_matter and j.state='ready'
      and d.status<>'archived' and v.status='available' and v.storage_cleaned_at is null
      and public.can_access_document(d.id,d.firm_id)
    order by d.updated_at desc,d.id limit 13
  ), selected as (
    select * from eligible order by updated_at desc,id limit 12
  ), parts as materialized (
    select d.id,d.name,d.version_id as version,d.version_number,d.generation,
      c.ordinal,c.page_number,c.is_ocr,c.body,c.claims
    from selected d join private.ai_chunks c on c.document_id=d.id
    order by c.ordinal,d.id limit 1025
  )
  select jsonb_build_object(
    'more',(select count(*)>12 from eligible) or (select count(*)>1024 from parts),
    'parts',coalesce(jsonb_agg(to_jsonb(p) order by p.ordinal,p.id),'[]'::jsonb)),
    coalesce(array_agg(distinct p.version),'{}'::uuid[])
    into result,versions from (select * from parts order by ordinal,id limit 1024) p;
  perform public.record_matter_ai_access(_firm,_matter,versions,'return');
  return result;
end $$;
revoke all on function public.ai_matter_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ai_matter_snapshot(uuid,uuid) to authenticated;
