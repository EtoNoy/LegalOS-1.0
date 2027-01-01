-- Synthetic rollback-only CRM register verification. May run against the approved synthetic hosted project.
-- Uses random IDs and no real records; no fixture survives the subtransaction.
do $qa$
declare
  f uuid:=gen_random_uuid(); other_f uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); other_c uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); solicitor_id uuid:=gen_random_uuid(); outsider_id uuid:=gen_random_uuid();
  direct_doc uuid:=gen_random_uuid(); restricted_doc uuid:=gen_random_uuid(); unrelated_doc uuid:=gen_random_uuid();
  e uuid:=gen_random_uuid(); older_e uuid:=gen_random_uuid(); future_e uuid:=gen_random_uuid();
  p uuid; stage uuid; payload jsonb;
  filters jsonb;
begin
  begin
    insert into auth.users(id,email) values (owner_id,owner_id||'@example.invalid'),(solicitor_id,solicitor_id||'@example.invalid'),(outsider_id,outsider_id||'@example.invalid');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    insert into public.firms(id,name) values (f,'Synthetic CRM register QA 20270101'),(other_f,'Synthetic CRM outsider register QA 20270101');
    insert into public.firm_memberships(firm_id,user_id,role,status) values (f,owner_id,'owner','active'),(f,solicitor_id,'solicitor','active'),(other_f,outsider_id,'owner','active');
    insert into public.clients(id,firm_id,name) values (c,f,'Synthetic CRM client'),(other_c,f,'Synthetic other client');
    insert into public.matters(id,firm_id,title,client_id,is_restricted) values (m,f,'Synthetic restricted matter',c,true);
    insert into public.documents(id,firm_id,client_id,matter_id,name) values
      (direct_doc,f,c,null,'Synthetic direct document'),(restricted_doc,f,c,m,'Synthetic restricted document'),(unrelated_doc,f,other_c,null,'Synthetic unrelated document');
    select id into p from public.crm_pipelines where firm_id=f and is_default;
    select id into stage from public.crm_pipeline_stages where firm_id=f and pipeline_id=p and is_entry_stage;
    if p is null or stage is null then raise exception 'default pipeline not created'; end if;
    insert into public.enquiries(id,firm_id,pipeline_id,pipeline_stage_id,name,created_at,assigned_to) values
      (e,f,p,stage,'Synthetic due task enquiry',now(),solicitor_id),
      (older_e,f,p,stage,'Synthetic old but no task enquiry',now()-interval '3 days',solicitor_id),
      (future_e,f,p,stage,'Synthetic future task enquiry',now(),owner_id);
    insert into public.tasks(firm_id,enquiry_id,title,completed,due_at,assignee_id) values
      (f,e,'Synthetic actual due task',false,now()-interval '1 hour',solicitor_id),
      (f,e,'Synthetic completed older task',true,now()-interval '2 days',solicitor_id),
      (f,future_e,'Synthetic future task',false,now()+interval '1 day',owner_id);
    filters:=jsonb_build_object('clientId',c,'quickView','all','filingScope','all','folderId','','matterId','','status','all','category','all','categoryGroup','All documents','days','all');
    execute 'set local role authenticated';
    payload:=public.document_register_page(f,'',null,null,50,filters);
    if (payload->>'total')::int<>2 then raise exception 'owner document count %',payload->>'total';end if;
    if not exists(select 1 from jsonb_array_elements(payload->'records') r where r->>'id'=direct_doc::text) then raise exception 'direct document missing';end if;
    if exists(select 1 from jsonb_array_elements(payload->'records') r where r->>'id'=unrelated_doc::text) then raise exception 'unrelated document returned';end if;
    if (select count(*) from public.enquiries en where en.firm_id=f and en.pipeline_id=p and en.status not in ('converted','declined') and exists(select 1 from public.tasks t where t.firm_id=en.firm_id and t.enquiry_id=en.id and not t.completed and t.due_at<=now())) <> 1 then raise exception 'due view mismatch';end if;
    if (select count(*) from public.enquiries en where en.firm_id=f and en.pipeline_id=p and en.created_at<=now()-interval '48 hours') <> 1 then raise exception 'stale view mismatch';end if;
    perform set_config('request.jwt.claim.sub',solicitor_id::text,true);
    payload:=public.document_register_page(f,'',null,null,50,filters);
    if (payload->>'total')::int<>1 or payload->'records'->0->>'id'<>direct_doc::text then raise exception 'restricted matter document exposed';end if;
    perform set_config('request.jwt.claim.sub',outsider_id::text,true);
    if exists(select 1 from public.enquiries en where en.firm_id=f) or exists(select 1 from public.tasks t where t.firm_id=f) then raise exception 'cross-firm rows exposed';end if;
    execute 'reset role';
    raise exception 'crm_qa_rollback' using errcode='P0001';
  exception when raise_exception then
    if sqlerrm <> 'crm_qa_rollback' then raise;end if;
  end;
end $qa$;
do $rollback_check$ begin
  if exists(select 1 from public.firms where name in ('Synthetic CRM register QA 20270101','Synthetic CRM outsider register QA 20270101')) then
    raise exception 'CRM synthetic fixtures were not rolled back';
  end if;
end $rollback_check$;
