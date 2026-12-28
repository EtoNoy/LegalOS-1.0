-- Rebuild derived rows, never modify the legal source during an administrative reindex.
create function private.ai_refresh(_doc uuid) returns void language plpgsql security definer set search_path='' as $$
declare d public.documents;
begin
 select * into d from public.documents where id=_doc for share;
 if not found then return; end if;
 perform 1 from public.matters where id=d.matter_id and firm_id=d.firm_id for share;
 delete from private.ai_jobs where document_id=d.id;
 if d.status='archived' or d.matter_id is null or not exists(select from private.ai_firms where firm_id=d.firm_id) then return;end if;
 if d.current_version_id is not null then
   perform 1 from public.document_versions where id=d.current_version_id and document_id=d.id and firm_id=d.firm_id
     and status='available' and storage_cleaned_at is null and content_sha256 is not null and file_size>0 for share;
   if not found then return; end if;
 elsif d.storage_path is not null or nullif(btrim(d.description),'') is null then return;
 end if;
 insert into private.ai_jobs(document_id,firm_id,matter_id,version_id)
 values(d.id,d.firm_id,d.matter_id,d.current_version_id);
end $$;
revoke all on function private.ai_refresh(uuid) from public,anon,authenticated,service_role;

create or replace function private.ai_enqueue() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.firm_id,old.matter_id,old.status,old.current_version_id,old.description,old.storage_path)
 is not distinct from (new.firm_id,new.matter_id,new.status,new.current_version_id,new.description,new.storage_path) then return new;end if;
 perform private.ai_refresh(new.id);
 return new;
end $$;

-- Available versions and checksums are immutable. Finalization switches the
-- document pointer under its lock and the document trigger replaces the job.
create function public.ai_coverage(_firm uuid,_matter uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true
 or public.is_firm_member(_firm) is not true or public.can_access_matter(_matter) is not true
 or not exists(select from public.matters where id=_matter and firm_id=_firm) then raise exception 'Unavailable'; end if;
 return (select jsonb_build_object('total',count(*),'ready',count(*) filter(where j.state='ready'),
 'pending',count(*) filter(where j.state in ('queued','sent','running')),'failed',count(*) filter(where j.state='failed'))
 from public.documents d left join private.ai_jobs j on j.document_id=d.id and j.firm_id=d.firm_id and j.matter_id=d.matter_id
 and j.version_id is not distinct from d.current_version_id
 where d.firm_id=_firm and d.matter_id=_matter and d.status<>'archived' and public.can_access_document(d.id,d.firm_id));
end $$;
revoke all on function public.ai_coverage(uuid,uuid) from public,anon;
grant execute on function public.ai_coverage(uuid,uuid) to authenticated;
