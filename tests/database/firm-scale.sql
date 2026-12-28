-- Disposable cluster only. One synthetic current revision and one excerpt per file.
begin;
insert into private.ai_firms values(md5('firm')::uuid);
insert into documents(id,firm_id,matter_id,name)
select md5('bulk'||n)::uuid,md5('firm')::uuid,md5('matter')::uuid,'Batch '||n||'.pdf'
from generate_series(1,15000)n;
insert into document_versions(id,firm_id,document_id,version_number,storage_path,original_filename,uploaded_by,status,content_sha256,file_size)
select md5('rev'||id)::uuid,firm_id,id,1,firm_id||'/'||id||'/1.pdf',name,auth.uid(),'available',repeat('a',64),128
from documents where name like 'Batch %';
update documents set current_version_id=md5('rev'||id)::uuid where name like 'Batch %';
insert into private.ai_chunks(document_id,ordinal,page_number,page_end,body,embedding)
select document_id,1,1,true,case when document_id=md5('bulk15000')::uuid
 then 'His partner slapped him during an argument about their daughter.' else 'Routine administrative note' end,
 array[1::real]||array_fill(0::real,array[383]) from private.ai_jobs;
analyze private.ai_jobs;
analyze private.ai_chunks;
select clock_timestamp() as publication_start;
update private.ai_jobs set state='ready';
select clock_timestamp() as publication_end;
analyze private.ai_jobs;
analyze private.ai_chunks;
analyze documents;
analyze document_versions;
select clock_timestamp() as search_start;
do $$
declare hits jsonb; f uuid:=md5('firm')::uuid; q real[]:=array[0::real,1::real]||array_fill(0::real,array[382]);
begin
 if (select count(*) from private.ai_chunks)<>15000 then raise exception 'Incomplete scale fixture'; end if;
 hits:=public.ai_firm_evidence(f,q,'girlfriend boyfriend partner slapped child daughter');
 if jsonb_array_length(hits)<>1 or hits->0->>'name' is distinct from 'Batch 15000.pdf' then raise exception 'Lost evidence'; end if;
 if public.ai_firm_evidence(f,q,'unmatched')<>'[]'::jsonb then raise exception 'Incorrect match'; end if;
end $$;
select clock_timestamp() as search_end;
set local role authenticated;
select clock_timestamp() as discovery_start;
do $$ declare hits jsonb;begin
 hits:=public.workspace_discovery(md5('firm')::uuid,'Batch 15000.pdf');
 if jsonb_array_length(hits)<>30 or hits->0->>'title' is distinct from 'Batch 15000.pdf' then raise exception 'Discovery ranking';end if;
end $$;
select clock_timestamp() as discovery_end;
rollback;
