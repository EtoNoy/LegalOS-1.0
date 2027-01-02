-- Rollback-only direct client follow-up and complete authorised task register QA.
do $qa$
declare f uuid:=gen_random_uuid(); f2 uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); other_c uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid();
  direct_id uuid:=gen_random_uuid(); report jsonb; caught boolean;
begin
  begin
    insert into auth.users(id,email) values(o,o||'@example.invalid'),(s,s||'@example.invalid'),(x,x||'@example.invalid');
    perform set_config('request.jwt.claim.sub',o::text,true);
    insert into public.firms(id,name) values(f,'Synthetic CRM general followups QA'),(f2,'Synthetic CRM general followups outsider QA');
    insert into public.firm_memberships(firm_id,user_id,role,status) values(f,o,'owner','active'),(f,s,'solicitor','active'),(f2,x,'owner','active');
    insert into public.clients(id,firm_id,name) values(c,f,'Synthetic direct client'),(other_c,f2,'Synthetic unrelated client');
    insert into public.matters(id,firm_id,client_id,title,is_restricted) values(m,f,c,'Synthetic general matter',false),(m2,f,c,'Synthetic restricted matter',true);
    insert into public.tasks(firm_id,matter_id,title,due_at) values(f,m,'Synthetic visible task',now()+interval '1 day'),(f,m2,'Synthetic restricted task',now()-interval '1 day');
    execute 'set local role authenticated';
    insert into public.tasks(id,firm_id,client_id,title,due_at,assignee_id) values(direct_id,f,c,'Synthetic direct task',now()-interval '1 hour',s);
    insert into public.tasks(firm_id,client_id,title,completed,due_at) values(f,c,'Synthetic completed task',true,now()-interval '2 days');
    caught:=false;
    begin insert into public.tasks(firm_id,client_id,matter_id,title) values(f,c,m,'Invalid dual-linked task'); exception when check_violation then caught:=true;end;
    if not caught then raise exception 'dual client and matter link allowed';end if;
    report:=public.crm_client_followups_page(f,c,0,2);
    if (report->>'total')::int<>4 or (report->>'open')::int<>3 or (report->>'overdue')::int<>2 or jsonb_array_length(report->'records')<>2 then raise exception 'owner followup counts or paging incorrect: %',report;end if;
    perform set_config('request.jwt.claim.sub',s::text,true);
    report:=public.crm_client_followups_page(f,c,0,50);
    if (report->>'total')::int<>3 or (report->>'open')::int<>2 or (report->>'overdue')::int<>1 then raise exception 'restricted task leaked in counts: %',report;end if;
    if exists(select 1 from jsonb_array_elements(report->'records') item where item->>'matter_id'=m2::text) or not exists(select 1 from jsonb_array_elements(report->'records') item where item->>'id'=direct_id::text) then raise exception 'incorrect visible task records';end if;
    update public.tasks set completed=true where id=direct_id and firm_id=f;
    report:=public.crm_client_followups_page(f,c,0,50);
    if (report->>'open')::int<>1 or (report->>'overdue')::int<>0 then raise exception 'completion did not update counts';end if;
    caught:=false;
    begin insert into public.tasks(firm_id,client_id,title) values(f,other_c,'Invalid cross-firm task');exception when foreign_key_violation then caught:=true;end;
    if not caught then raise exception 'cross-firm relationship accepted';end if;
    perform set_config('request.jwt.claim.sub',x::text,true);
    caught:=false;
    begin perform public.crm_client_followups_page(f,c,0,50);exception when insufficient_privilege then caught:=true;end;
    if not caught then raise exception 'outside firm tasks exposed';end if;
    execute 'reset role';raise exception 'crm_general_followups_rollback';
  exception when raise_exception then if sqlerrm<>'crm_general_followups_rollback' then raise;end if;
  end;
end $qa$;
do $rollback_check$ begin
  if exists(select 1 from public.firms where name in ('Synthetic CRM general followups QA','Synthetic CRM general followups outsider QA')) then raise exception 'QA fixture survived';end if;
end $rollback_check$;
