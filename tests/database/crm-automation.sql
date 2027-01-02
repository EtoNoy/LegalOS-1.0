-- Rollback-only test of opt-in automation and prospective stage history.
do $qa$
declare f uuid:=gen_random_uuid(); f2 uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
  p uuid; e uuid:=gen_random_uuid(); entry_id uuid; stage_id uuid; first_task uuid; caught boolean; n integer;
begin
  begin
    insert into auth.users(id,email) values(o,o||'@example.invalid'),(s,s||'@example.invalid'),(x,x||'@example.invalid');
    perform set_config('request.jwt.claim.sub',o::text,true);
    insert into public.firms(id,name) values(f,'Synthetic CRM stage automation QA'),(f2,'Synthetic CRM stage automation outsider QA');
    insert into public.firm_memberships(firm_id,user_id,role,status) values(f,o,'owner','active'),(f,s,'solicitor','active'),(f2,x,'owner','active');
    select id into p from public.crm_pipelines where firm_id=f and is_default;
    select id into entry_id from public.crm_pipeline_stages where pipeline_id=p and is_entry_stage;
    select id into stage_id from public.crm_pipeline_stages where pipeline_id=p and stage_type='active' and not is_entry_stage order by sort_order limit 1;
    if stage_id is null then raise exception 'fixture needs two active stages';end if;
    execute 'set local role authenticated';
    insert into public.crm_stage_follow_up_rules(stage_id,firm_id,pipeline_id,title,delay_hours,enabled) values(stage_id,f,p,'Synthetic automatic follow-up',48,true);
    insert into public.enquiries(id,firm_id,pipeline_id,pipeline_stage_id,name,assigned_to) values(e,f,p,entry_id,'Synthetic stage history enquiry',s);
    if exists(select 1 from public.tasks where enquiry_id=e) then raise exception 'task generated without enabled rule';end if;
    if (select count(*) from public.crm_enquiry_stage_history where enquiry_id=e)<>1 then raise exception 'initial movement not recorded';end if;
    perform set_config('request.jwt.claim.sub',s::text,true);
    update public.enquiries set pipeline_stage_id=stage_id where id=e;
    select id into first_task from public.tasks where enquiry_id=e and firm_id=f and title='Synthetic automatic follow-up';
    if first_task is null then raise exception 'rule task not created';end if;
    if not exists(select 1 from public.tasks t join public.enquiries en on en.id=t.enquiry_id where t.id=first_task and t.assignee_id=s and t.matter_id is null and t.due_at=en.stage_entered_at+interval '48 hours') then raise exception 'rule task assignment or deadline mismatch';end if;
    if not exists(select 1 from public.crm_enquiry_stage_history where enquiry_id=e and from_stage_id=entry_id and to_stage_id=stage_id and actor_id=s and follow_up_task_id=first_task) then raise exception 'history movement missing metadata';end if;
    update public.enquiries set name='Synthetic updated name' where id=e;
    if (select count(*) from public.crm_enquiry_stage_history where enquiry_id=e)<>2 then raise exception 'non-stage change recorded as movement';end if;
    update public.enquiries set pipeline_stage_id=entry_id where id=e;
    update public.enquiries set pipeline_stage_id=stage_id where id=e;
    if (select count(*) from public.tasks where enquiry_id=e)<>1 then raise exception 'duplicate incomplete rule task created';end if;
    update public.tasks set completed=true where id=first_task;
    update public.enquiries set pipeline_stage_id=entry_id where id=e;
    update public.enquiries set pipeline_stage_id=stage_id where id=e;
    if (select count(*) from public.tasks where enquiry_id=e)<>2 then raise exception 'completed task prevented new follow-up';end if;
    if (select count(*) from public.crm_enquiry_stage_history where enquiry_id=e)<>6 then raise exception 'movement count mismatch';end if;
    with attempt as (update public.crm_stage_follow_up_rules set enabled=false where firm_id=f returning crm_stage_follow_up_rules.stage_id) select count(*) into n from attempt;
    if n<>0 then raise exception 'non-owner edited automation';end if;
    caught:=false;
    begin insert into public.crm_enquiry_stage_history(firm_id,enquiry_id,pipeline_id,to_stage_id,to_stage_name,entered_at) values(f,e,p,stage_id,'Forged',now());exception when insufficient_privilege then caught:=true;end;
    if not caught then raise exception 'member forged history';end if;
    perform set_config('request.jwt.claim.sub',x::text,true);
    if exists(select 1 from public.crm_enquiry_stage_history where enquiry_id=e) or exists(select 1 from public.crm_stage_follow_up_rules where firm_id=f) then raise exception 'cross-firm automation or history exposed';end if;
    execute 'reset role';raise exception 'crm_automation_rollback';
  exception when raise_exception then if sqlerrm<>'crm_automation_rollback' then raise;end if;
  end;
end $qa$;
do $rollback_check$ begin
  if exists(select 1 from public.firms where name in ('Synthetic CRM stage automation QA','Synthetic CRM stage automation outsider QA')) then raise exception 'QA fixture survived';end if;
end $rollback_check$;
