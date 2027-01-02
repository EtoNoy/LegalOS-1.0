-- Rollback-only CRM intake and analytics fixture.
do $qa$
declare f uuid:=gen_random_uuid(); f2 uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
  p uuid; st uuid; e uuid:=gen_random_uuid(); saved uuid; report jsonb; caught boolean;
begin
  begin
    insert into auth.users(id,email) values (o,o||'@example.invalid'),(s,s||'@example.invalid'),(x,x||'@example.invalid');
    perform set_config('request.jwt.claim.sub',o::text,true);
    insert into public.firms(id,name) values (f,'Synthetic CRM insights QA'),(f2,'Synthetic CRM insights outsider QA');
    insert into public.firm_memberships(firm_id,user_id,role,status) values (f,o,'owner','active'),(f,s,'solicitor','active'),(f2,x,'owner','active');
    select id into p from public.crm_pipelines where firm_id=f and is_default;
    select id into st from public.crm_pipeline_stages where pipeline_id=p and is_entry_stage;
    insert into public.enquiries(id,firm_id,pipeline_id,pipeline_stage_id,name,lead_source,preferred_contact,jurisdiction,key_date,qualification_status) values (e,f,p,st,'Synthetic website enquiry','website','email','NSW',current_date+7,'needs_information');
    insert into public.enquiries(firm_id,pipeline_id,pipeline_stage_id,name,lead_source,created_at,qualification_status) values (f,p,st,'Synthetic older enquiry','phone',now()-interval '45 days','qualified');
    execute 'set local role authenticated';
    insert into public.crm_saved_views(firm_id,user_id,name,kind,filters) values (f,o,'My view','enquiries','{"kind":"enquiries"}') returning id into saved;
    insert into public.crm_enquiry_notes(firm_id,enquiry_id,author_id,body,channel,direction,outcome,occurred_at)
      values (f,e,o,'Synthetic communication','phone','outgoing','message_left',now()-interval '1 hour');
    if not exists(select 1 from public.crm_enquiry_notes where enquiry_id=e and outcome='message_left') then raise exception 'activity outcome not stored';end if;
    caught:=false;
    begin
      insert into public.crm_enquiry_notes(firm_id,enquiry_id,author_id,body,channel,direction,outcome) values(f,e,o,'Invalid','phone','internal','no_answer');
    exception when check_violation then caught:=true;end;
    if not caught then raise exception 'invalid activity direction accepted';end if;
    report:=public.crm_pipeline_insights(f,p,30);
    if (report->>'received')::int<>1 or (report->>'open')::int<>1 or (report->>'qualificationNeeded')::int<>1 then raise exception 'insights cohort mismatch: %',report;end if;
    if report->'sources'->0->>'source'<>'website' or jsonb_array_length(report->'sources')<>1 then raise exception 'source aggregation mismatch';end if;
    if not exists(select 1 from jsonb_array_elements(report->'stages') item where item->>'id'=st::text and (item->>'total')::int=2 and (item->>'known_age')::int=2) then raise exception 'workload did not include older enquiry';end if;
    perform set_config('request.jwt.claim.sub',s::text,true);
    if exists(select 1 from public.crm_saved_views where id=saved) then raise exception 'same firm saved view exposed';end if;
    delete from public.crm_saved_views where id=saved;
    if found then raise exception 'someone else deleted the saved view';end if;
    caught:=false;
    begin
      insert into public.crm_saved_views(firm_id,user_id,name,kind,filters) values(f,o,'Spoof','enquiries','{}');
    exception when insufficient_privilege then caught:=true;end;
    if not caught then raise exception 'spoofed saved view author';end if;
    report:=public.crm_pipeline_insights(f,p,30);
    if (report->>'received')::int<>1 then raise exception 'active member cannot see insights';end if;
    perform set_config('request.jwt.claim.sub',x::text,true);
    caught:=false;
    begin perform public.crm_pipeline_insights(f,p,30); exception when insufficient_privilege then caught:=true;end;
    if not caught then raise exception 'cross-firm insights exposed';end if;
    if exists(select 1 from public.crm_enquiry_notes where enquiry_id=e) or exists(select 1 from public.crm_saved_views where firm_id=f) then raise exception 'cross-firm intake data exposed';end if;
    execute 'reset role'; raise exception 'crm_insight_qa_rollback';
  exception when raise_exception then if sqlerrm<>'crm_insight_qa_rollback' then raise;end if;
  end;
end $qa$;
do $rollback_check$ begin
  if exists(select 1 from public.firms where name in ('Synthetic CRM insights QA','Synthetic CRM insights outsider QA')) then raise exception 'QA fixtures survived';end if;
end $rollback_check$;
