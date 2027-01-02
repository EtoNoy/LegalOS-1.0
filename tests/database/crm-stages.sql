-- Synthetic, rollback-only CRM stage configuration and transition checks.
do $qa$
declare
  f uuid:=gen_random_uuid(); f2 uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); solicitor_id uuid:=gen_random_uuid(); outsider_id uuid:=gen_random_uuid();
  p uuid; entry_id uuid; qualified_id uuid; hold_id uuid; lost_id uuid; en uuid:=gen_random_uuid();
  config jsonb; persisted jsonb; v timestamptz; t timestamptz; old_t timestamptz; caught boolean;
begin
  begin
    insert into auth.users(id,email) values (owner_id,owner_id||'@example.invalid'),(solicitor_id,solicitor_id||'@example.invalid'),(outsider_id,outsider_id||'@example.invalid');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    insert into public.firms(id,name) values (f,'Synthetic CRM stages QA'),(f2,'Synthetic CRM stages outsider QA');
    insert into public.firm_memberships(firm_id,user_id,role,status) values (f,owner_id,'owner','active'),(f,solicitor_id,'solicitor','active'),(f2,outsider_id,'owner','active');
    config:='[{"name":"Entry","colour":"blue","stage_type":"active","is_entry_stage":true,"target_days":2},{"name":"Qualified","colour":"violet","stage_type":"active","is_entry_stage":false,"required_fields":["contact","conflict_clear"],"target_days":5},{"name":"On hold","colour":"amber","stage_type":"on_hold","is_entry_stage":false},{"name":"Not proceeding","colour":"red","stage_type":"lost","is_entry_stage":false}]';
    execute 'set local role authenticated';
    p:=public.save_crm_pipeline_configuration(f,null,'QA Config',null,'{}',false,true,config,null);
    select updated_at into v from public.crm_pipelines where id=p;
    select id into entry_id from public.crm_pipeline_stages where pipeline_id=p and is_entry_stage;
    select id into qualified_id from public.crm_pipeline_stages where pipeline_id=p and name='Qualified';
    select id into hold_id from public.crm_pipeline_stages where pipeline_id=p and name='On hold';
    select id into lost_id from public.crm_pipeline_stages where pipeline_id=p and name='Not proceeding';
    if (select count(*) from public.crm_pipeline_stages where pipeline_id=p)<>4 then raise exception 'stage count mismatch';end if;
    insert into public.enquiries(id,firm_id,pipeline_id,pipeline_stage_id,name) values(en,f,p,entry_id,'Synthetic stage test');
    select stage_entered_at into old_t from public.enquiries where id=en;
    if old_t is null then raise exception 'missing stage entry timestamp';end if;
    update public.enquiries set stage_entered_at=now()-interval '1 year',name='Synthetic stage test updated' where id=en;
    if (select stage_entered_at from public.enquiries where id=en) is distinct from old_t then raise exception 'timestamp tampered';end if;
    caught:=false;
    begin
      update public.enquiries set pipeline_stage_id=qualified_id where id=en;
    exception when raise_exception then
      if sqlerrm not like 'Before entering%' then raise;end if; caught:=true;
    end;
    if not caught then raise exception 'missing qualification check';end if;
    update public.enquiries set email='synthetic@example.invalid',conflict_check_status='clear',pipeline_stage_id=qualified_id where id=en;
    select stage_entered_at into t from public.enquiries where id=en;
    if t<=old_t then raise exception 'stage timestamp not updated';end if;
    caught:=false;
    begin
      update public.enquiries set pipeline_stage_id=hold_id where id=en;
    exception when raise_exception then
      if sqlerrm not like 'An on-hold enquiry%' then raise;end if; caught:=true;
    end;
    if not caught then raise exception 'missing hold check';end if;
    update public.enquiries set pipeline_stage_id=hold_id,hold_reason='Awaiting documents',review_at=now()+interval '2 days' where id=en;
    if (select hold_reason from public.enquiries where id=en)<>'Awaiting documents' then raise exception 'hold reason missing';end if;
    caught:=false;
    begin
      update public.enquiries set pipeline_stage_id=lost_id,status='declined' where id=en;
    exception when raise_exception then
      if sqlerrm not like 'Record a reason%' then raise;end if; caught:=true;
    end;
    if not caught then raise exception 'missing unsuccessful reason check';end if;
    update public.enquiries set pipeline_stage_id=lost_id,status='declined',closed_reason='Client declined' where id=en;
    if exists(select 1 from public.enquiries where id=en and (review_at is not null or hold_reason is not null)) then raise exception 'hold metadata not cleared';end if;
    update public.enquiries set pipeline_stage_id=entry_id,status='contacted' where id=en;
    if exists(select 1 from public.enquiries where id=en and closed_reason is not null) then raise exception 'closure metadata not cleared';end if;
    -- Reject invalid and stale configurations without renaming the pipeline or deleting an occupied stage.
    select jsonb_agg(jsonb_build_object('id',id,'name',name,'colour',colour,'stage_type',stage_type,'is_entry_stage',is_entry_stage,'required_fields',required_fields,'target_days',target_days) order by sort_order) into persisted from public.crm_pipeline_stages where pipeline_id=p;
    caught:=false;
    begin
      perform public.save_crm_pipeline_configuration(f,p,'Invalid update',null,'{}',false,true,persisted,v-interval '1 day');
    exception when raise_exception then
      if sqlerrm not like 'This pipeline changed%' then raise;end if; caught:=true;
    end;
    if not caught then raise exception 'stale pipeline edit accepted';end if;
    caught:=false;
    begin
      perform public.save_crm_pipeline_configuration(f,p,'Invalid update',null,'{}',false,true,
        jsonb_set(persisted,'{0,required_fields}','["contact"]'),v);
    exception when raise_exception then
      if sqlerrm not like 'The starting stage%' then raise;end if; caught:=true;
    end;
    if not caught or (select name from public.crm_pipelines where id=p)<>'QA Config' then raise exception 'invalid configuration changed saved state';end if;
    perform public.save_crm_pipeline_configuration(f,p,'QA Updated',null,'{}',false,true,persisted,v);
    if (select name from public.crm_pipelines where id=p)<>'QA Updated' then raise exception 'valid update failed';end if;
    perform set_config('request.jwt.claim.sub',solicitor_id::text,true);
    caught:=false;
    begin
      perform public.save_crm_pipeline_configuration(f,null,'Forbidden',null,'{}',false,true,config,null);
    exception when insufficient_privilege then caught:=true;
    end;
    if not caught then raise exception 'solicitor wrote owner configuration';end if;
    perform set_config('request.jwt.claim.sub',outsider_id::text,true);
    if exists(select 1 from public.crm_pipeline_stages where pipeline_id=p) or exists(select 1 from public.enquiries where id=en) then raise exception 'cross firm data visible';end if;
    caught:=false;
    begin
      perform public.save_crm_pipeline_configuration(f,null,'Forbidden',null,'{}',false,true,config,null);
    exception when insufficient_privilege then caught:=true;
    end;
    if not caught then raise exception 'outsider configured a pipeline';end if;
    execute 'reset role';
    raise exception 'crm_stages_qa_rollback';
  exception when raise_exception then
    if sqlerrm<>'crm_stages_qa_rollback' then raise;end if;
  end;
end $qa$;
do $rollback_check$ begin
  if exists(select 1 from public.firms where name in ('Synthetic CRM stages QA','Synthetic CRM stages outsider QA')) then raise exception 'QA fixtures survived';end if;
end $rollback_check$;
