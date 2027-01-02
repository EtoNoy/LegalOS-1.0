-- Transactional CRM pipeline configuration and prospective stage timing.
alter table public.crm_pipeline_stages
  add column required_fields text[] not null default '{}',
  add column target_days integer,
  add constraint crm_stage_required_fields_check check (
    required_fields <@ array['contact','practice_area','conflict_clear','consultation','owner','intake_summary']::text[]
    and array_position(required_fields,null) is null
    and (not is_entry_stage or cardinality(required_fields)=0)
  ),
  add constraint crm_stage_target_days_check check (target_days between 1 and 365);
alter table public.enquiries
  add column stage_entered_at timestamptz,
  add column closed_reason text check (length(closed_reason)<=1000),
  add column hold_reason text check (length(hold_reason)<=1000),
  add column review_at timestamptz;
comment on column public.enquiries.stage_entered_at is 'Recorded prospectively; NULL means historical stage entry time is unknown.';
create index enquiries_stage_entered_idx on public.enquiries(firm_id,pipeline_id,pipeline_stage_id,stage_entered_at);
create index enquiries_hold_review_idx on public.enquiries(firm_id,review_at) where review_at is not null;

create function private.enforce_crm_stage_transition() returns trigger
language plpgsql security invoker set search_path = '' as $fn$
declare stage public.crm_pipeline_stages%rowtype; field text;
begin
  if tg_op='UPDATE' then
    if (new.pipeline_id,new.pipeline_stage_id) is not distinct from (old.pipeline_id,old.pipeline_stage_id) then
      new.stage_entered_at:=old.stage_entered_at;
      new.closed_reason:=old.closed_reason; new.hold_reason:=old.hold_reason; new.review_at:=old.review_at;
      return new;
    end if;
    -- A change of outcome cannot reuse the reason or review date from a previous stage.
    if new.closed_reason is not distinct from old.closed_reason then new.closed_reason:=null; end if;
    if new.hold_reason is not distinct from old.hold_reason and new.review_at is not distinct from old.review_at then
      new.hold_reason:=null; new.review_at:=null;
    end if;
  end if;
  select s.* into stage from public.crm_pipeline_stages s
    where s.id=new.pipeline_stage_id and s.pipeline_id=new.pipeline_id and s.firm_id=new.firm_id;
  if not found then raise exception 'Choose a valid stage in this firm pipeline.'; end if;
  if tg_op='UPDATE' and (old.status='converted' or old.client_id is not null) and stage.stage_type<>'won' then
    raise exception 'Converted enquiries must remain in a successful stage.';
  end if;
  foreach field in array stage.required_fields loop
    if (field='contact' and nullif(btrim(new.email),'') is null and nullif(btrim(new.phone),'') is null)
       or (field='practice_area' and nullif(btrim(new.practice_area),'') is null)
       or (field='conflict_clear' and new.conflict_check_status is distinct from 'clear')
       or (field='consultation' and new.consultation_at is null)
       or (field='owner' and new.assigned_to is null)
       or (field='intake_summary' and nullif(btrim(new.message),'') is null) then
      raise exception 'Before entering %, complete: %.',stage.name,replace(field,'_',' ');
    end if;
  end loop;
  if stage.stage_type='lost' then
    if nullif(btrim(new.closed_reason),'') is null then raise exception 'Record a reason for the unsuccessful outcome.'; end if;
    if new.status<>'declined' then raise exception 'An unsuccessful outcome must be declined.'; end if;
  else
    new.closed_reason:=null;
  end if;
  if stage.stage_type='on_hold' then
    if nullif(btrim(new.hold_reason),'') is null or new.review_at is null or new.review_at<=clock_timestamp() then
      raise exception 'An on-hold enquiry needs a reason and a future review date.';
    end if;
  else
    new.hold_reason:=null; new.review_at:=null;
  end if;
  if stage.stage_type='won' and (new.status<>'converted' or new.client_id is null) then
    raise exception 'Convert the enquiry into a client before entering a successful stage.';
  end if;
  new.stage_entered_at:=clock_timestamp();
  return new;
end $fn$;
revoke all on function private.enforce_crm_stage_transition() from public, anon, authenticated;
create trigger enquiries_crm_stage_transition before insert or update on public.enquiries
for each row execute function private.enforce_crm_stage_transition();

create function public.save_crm_pipeline_configuration(
  _firm_id uuid, _pipeline_id uuid, _name text, _description text,
  _practice_areas text[], _is_default boolean, _is_active boolean,
  _stages jsonb, _expected_updated_at timestamptz
) returns uuid
language plpgsql security invoker set search_path = '' as $fn$
declare p uuid:=_pipeline_id; current_version timestamptz; item jsonb; sid uuid;
  ids uuid[]:='{}'; requested uuid[]:='{}'; req text[]; entry_count integer:=0; outcomes integer:=0;
  kind text; pos integer:=0; existing_type text;
begin
  if auth.uid() is null or not coalesce(public.has_firm_role(_firm_id,array['owner']::public.firm_role[]),false) then
    raise exception 'Only firm owners can configure CRM pipelines.' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(_firm_id::text, 10376));
  if nullif(btrim(_name),'') is null or length(btrim(_name))>120 or length(coalesce(_description,''))>500
     or _is_default is null or _is_active is null or cardinality(coalesce(_practice_areas,'{}'))>40 then
    raise exception 'Invalid pipeline configuration.';
  end if;
  if _is_default and not _is_active then raise exception 'The default pipeline must remain active.'; end if;
  if not _is_default and not exists(select 1 from public.crm_pipelines where firm_id=_firm_id and is_default and is_active and id is distinct from p) then
    raise exception 'Keep an active default pipeline for automatic enquiry assignment.';
  end if;
  if p is not null then
    select updated_at into current_version from public.crm_pipelines where id=p and firm_id=_firm_id for update;
    if not found then raise exception 'Pipeline not found in this firm.'; end if;
    if _expected_updated_at is null or current_version is distinct from _expected_updated_at then
      raise exception 'This pipeline changed. Reload it before saving.';
    end if;
  end if;
  if jsonb_typeof(_stages) is distinct from 'array' then raise exception 'Invalid pipeline stages.'; end if;
  if jsonb_array_length(_stages) not between 2 and 30 then raise exception 'A pipeline needs between 2 and 30 stages.'; end if;
  for item in select value from jsonb_array_elements(_stages) loop
    kind:=item->>'stage_type';
    if nullif(btrim(item->>'name'),'') is null or length(btrim(item->>'name'))>80 or length(coalesce(item->>'description',''))>300
       or kind is null or kind not in ('active','won','lost','on_hold')
       or coalesce(item->>'colour','') not in ('slate','blue','violet','amber','green','red')
       or jsonb_typeof(item->'is_entry_stage') is distinct from 'boolean' then
      raise exception 'Invalid stage name, description, colour or type.';
    end if;
    if item ? 'required_fields' and jsonb_typeof(item->'required_fields') is distinct from 'array' then raise exception 'Invalid required fields.'; end if;
    select coalesce(array_agg(distinct v),'{}') into req from jsonb_array_elements_text(coalesce(item->'required_fields','[]')) t(v);
    if array_position(req,null) is not null or not (req <@ array['contact','practice_area','conflict_clear','consultation','owner','intake_summary']::text[]) then
      raise exception 'Unknown stage requirement.';
    end if;
    if (item->>'is_entry_stage')::boolean then
      entry_count:=entry_count+1;
      if kind<>'active' or cardinality(req)>0 then raise exception 'The starting stage must be active with no entry requirements.'; end if;
    end if;
    if kind in ('won','lost') then outcomes:=outcomes+1; end if;
    if (item->>'target_days') is not null and (item->>'target_days')::integer not between 1 and 365 then raise exception 'Stage target must be 1–365 days.'; end if;
    sid:=nullif(item->>'id','')::uuid;
    if sid is not null then
      if sid=any(requested) then raise exception 'A stage appears more than once.'; end if;
      select stage_type into existing_type from public.crm_pipeline_stages where id=sid and firm_id=_firm_id and pipeline_id=p;
      if not found then raise exception 'A stage does not belong to this pipeline.'; end if;
      if existing_type<>kind and exists(select 1 from public.enquiries where firm_id=_firm_id and pipeline_stage_id=sid) then
        raise exception 'Move enquiries out before changing the type of an occupied stage.';
      end if;
      requested:=array_append(requested,sid);
    end if;
  end loop;
  if entry_count<>1 or outcomes>4 then raise exception 'Choose exactly one starting stage and at most four outcome stages.'; end if;
  if exists(select 1 from public.enquiries where firm_id=_firm_id and pipeline_id=p and not (pipeline_stage_id=any(requested))) then
    raise exception 'Move enquiries out of removed stages before saving.';
  end if;
  if _is_default then
    update public.crm_pipelines set is_default=false where firm_id=_firm_id and is_default and id is distinct from p;
  end if;
  if p is null then
    insert into public.crm_pipelines(firm_id,name,description,applies_to_practice_areas,is_default,is_active,created_by)
      values (_firm_id,btrim(_name),nullif(btrim(_description),''),coalesce(_practice_areas,'{}'),_is_default,_is_active,auth.uid()) returning id into p;
  else
    update public.crm_pipelines set name=btrim(_name),description=nullif(btrim(_description),''),
      applies_to_practice_areas=coalesce(_practice_areas,'{}'),is_default=_is_default,is_active=_is_active,updated_at=clock_timestamp()
      where id=p and firm_id=_firm_id;
  end if;
  update public.crm_pipeline_stages set is_entry_stage=false where firm_id=_firm_id and pipeline_id=p and is_entry_stage;
  for item in select value from jsonb_array_elements(_stages) loop
    sid:=nullif(item->>'id','')::uuid;
    kind:=item->>'stage_type';
    select coalesce(array_agg(distinct v),'{}') into req from jsonb_array_elements_text(coalesce(item->'required_fields','[]')) t(v);
    if sid is null then
      insert into public.crm_pipeline_stages(firm_id,pipeline_id,name,description,sort_order,colour,stage_type,is_entry_stage,is_terminal,required_fields,target_days)
        values (_firm_id,p,btrim(item->>'name'),nullif(btrim(item->>'description'),''),pos,item->>'colour',kind,(item->>'is_entry_stage')::boolean,kind in ('won','lost'),req,(item->>'target_days')::integer)
        returning id into sid;
    else
      update public.crm_pipeline_stages set name=btrim(item->>'name'),description=nullif(btrim(item->>'description'),''),sort_order=pos,colour=item->>'colour',
        stage_type=kind,is_entry_stage=(item->>'is_entry_stage')::boolean,is_terminal=kind in ('won','lost'),required_fields=req,target_days=(item->>'target_days')::integer,updated_at=clock_timestamp()
        where id=sid and firm_id=_firm_id and pipeline_id=p;
    end if;
    ids:=array_append(ids,sid); pos:=pos+1;
  end loop;
  delete from public.crm_pipeline_stages where firm_id=_firm_id and pipeline_id=p and not (id=any(ids));
  return p;
end $fn$;
revoke all on function public.save_crm_pipeline_configuration(uuid,uuid,text,text,text[],boolean,boolean,jsonb,timestamptz) from public,anon;
grant execute on function public.save_crm_pipeline_configuration(uuid,uuid,text,text,text[],boolean,boolean,jsonb,timestamptz) to authenticated;
