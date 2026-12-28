-- A third expired lease cannot be reclaimed or completed. Report the
-- terminal error to the uploader without unlocking the quarantined object.
create or replace function public.intake_prepare(_firm uuid,_matter uuid,_item uuid,_filename text,_size bigint,_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i private.intake; v public.document_versions; created jsonb; mime text;
begin
 if auth.uid() is null or not coalesce(public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]),false)
 or not coalesce(public.can_access_matter(_matter),false)
 or not exists(select from public.matters where id=_matter and firm_id=_firm)
 then raise exception 'Unavailable';end if;
 if _item is null or _filename is null or _filename<>btrim(_filename) or strpos(_filename,'..')>0 or _filename !~ '^[a-zA-Z0-9_ -][a-zA-Z0-9_. -]{0,235}[.](pdf|txt|csv)$'
 or _digest is null or _digest !~ '^[0-9a-f]{64}$' then raise exception 'Invalid import';end if;
 perform pg_advisory_xact_lock(hashtextextended(_item::text,0));
 select * into i from private.intake where item=_item;
 if not found then
  mime:=case when _filename like '%.pdf' then 'application/pdf' when _filename like '%.csv' then 'text/csv' else 'text/plain' end;
  created:=public.create_document_with_initial_version(_firm,_filename,'Other','received',null,_matter,null,_size,null,'{}',mime,_filename);
  insert into private.intake(item,firm,actor,matter,version,digest)
   values(_item,_firm,auth.uid(),_matter,(created->>'version_id')::uuid,_digest) returning * into i;
 end if;
 select dv.* into v from public.document_versions dv join public.documents d on d.id=dv.document_id
  where dv.id=i.version and dv.firm_id=_firm and d.matter_id=_matter and d.status<>'archived'
   and dv.uploaded_by=auth.uid() and public.can_access_document(d.id,_firm);
 if not found or (i.actor,i.firm,i.matter,i.digest,v.original_filename,v.file_size)
   is distinct from (auth.uid(),_firm,_matter,_digest,_filename,_size) then raise exception 'Unavailable'; end if;
 return jsonb_build_object('version',v.id,'path',v.storage_path,'mime',v.mime_type,'status',v.status,'scan',case when i.state in ('pending','scanning') and i.attempts>=3 and i.due<=now() then 'error' else i.state end,
  'present',exists(select from storage.objects where bucket_id='legal-documents' and name=v.storage_path),
  'recorded',v.content_sha256=i.digest,'attempts',i.attempts);
end $$;
