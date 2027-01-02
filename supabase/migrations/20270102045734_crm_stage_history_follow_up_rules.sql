-- Prospective stage history and opt-in internal follow-up task rules.
create table public.crm_stage_follow_up_rules (
  stage_id uuid primary key,
  firm_id uuid not null,
  pipeline_id uuid not null,
  title text not null check(length(btrim(title)) between 1 and 200),
  delay_hours integer not null check(delay_hours between 1 and 720),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  foreign key(stage_id,pipeline_id,firm_id) references public.crm_pipeline_stages(id,pipeline_id,firm_id) on delete cascade
);
alter table public.crm_stage_follow_up_rules enable row level security;
revoke all on public.crm_stage_follow_up_rules from public,anon,authenticated;
grant select,insert on public.crm_stage_follow_up_rules to authenticated;
grant update(title,delay_hours,enabled) on public.crm_stage_follow_up_rules to authenticated;
create policy crm_stage_rules_member_read on public.crm_stage_follow_up_rules for select to authenticated using(public.is_firm_member(firm_id));
create policy crm_stage_rules_owner_insert on public.crm_stage_follow_up_rules for insert to authenticated with check(public.has_firm_role(firm_id,array['owner']::public.firm_role[]));
create policy crm_stage_rules_owner_update on public.crm_stage_follow_up_rules for update to authenticated using(public.has_firm_role(firm_id,array['owner']::public.firm_role[])) with check(public.has_firm_role(firm_id,array['owner']::public.firm_role[]));
create trigger crm_stage_follow_up_rules_updated before update on public.crm_stage_follow_up_rules for each row execute function public.set_updated_at();

create table public.crm_enquiry_stage_history (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  enquiry_id uuid not null,
  pipeline_id uuid not null,
  from_stage_id uuid,
  from_stage_name text,
  to_stage_id uuid not null,
  to_stage_name text not null,
  entered_at timestamptz not null,
  previous_entered_at timestamptz,
  actor_id uuid references auth.users(id) on delete set null,
  follow_up_task_id uuid references public.tasks(id) on delete set null,
  foreign key(enquiry_id,firm_id) references public.enquiries(id,firm_id) on delete cascade
);
create index crm_enquiry_stage_history_page on public.crm_enquiry_stage_history(firm_id,enquiry_id,entered_at desc,id desc);
create index crm_enquiry_stage_history_rule_idx on public.crm_enquiry_stage_history(firm_id,enquiry_id,to_stage_id) where follow_up_task_id is not null;
alter table public.crm_enquiry_stage_history enable row level security;
revoke all on public.crm_enquiry_stage_history from public,anon,authenticated;
grant select on public.crm_enquiry_stage_history to authenticated;
create policy crm_enquiry_stage_history_member_read on public.crm_enquiry_stage_history for select to authenticated using(public.is_firm_member(firm_id));
comment on table public.crm_enquiry_stage_history is 'Prospective transactional stage history. Historical transitions predating this migration are not reconstructed.';

create function private.record_crm_stage_history() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare chosen public.crm_pipeline_stages%rowtype; rule public.crm_stage_follow_up_rules%rowtype;
  previous_id uuid; previous_name text; previous_at timestamptz; task_id uuid; assignee uuid;
begin
  if tg_op='UPDATE' then
    if (new.pipeline_id,new.pipeline_stage_id) is not distinct from (old.pipeline_id,old.pipeline_stage_id) then return new;end if;
    previous_id:=old.pipeline_stage_id; previous_at:=old.stage_entered_at;
    select name into previous_name from public.crm_pipeline_stages where id=old.pipeline_stage_id and pipeline_id=old.pipeline_id and firm_id=old.firm_id;
  end if;
  select * into chosen from public.crm_pipeline_stages where id=new.pipeline_stage_id and pipeline_id=new.pipeline_id and firm_id=new.firm_id;
  if not found then raise exception 'Invalid CRM stage.';end if;
  -- Only an owner-configured rule can create an internal enquiry task, never a matter task or external message.
  if chosen.stage_type in ('active','on_hold') and new.status not in ('converted','declined') then
    select * into rule from public.crm_stage_follow_up_rules where stage_id=chosen.id and firm_id=new.firm_id and pipeline_id=new.pipeline_id and enabled;
    if found and not exists(
      select 1 from public.crm_enquiry_stage_history h join public.tasks t on t.id=h.follow_up_task_id and t.firm_id=h.firm_id and t.enquiry_id=h.enquiry_id
      where h.enquiry_id=new.id and h.firm_id=new.firm_id and h.to_stage_id=chosen.id and not t.completed
    ) then
      if new.assigned_to is not null and exists(select 1 from public.firm_memberships where firm_id=new.firm_id and user_id=new.assigned_to and status='active') then assignee:=new.assigned_to;end if;
      insert into public.tasks(firm_id,enquiry_id,title,due_at,assignee_id,created_by)
        values(new.firm_id,new.id,rule.title,new.stage_entered_at+make_interval(hours=>rule.delay_hours),assignee,auth.uid())
        returning id into task_id;
    end if;
  end if;
  insert into public.crm_enquiry_stage_history(firm_id,enquiry_id,pipeline_id,from_stage_id,from_stage_name,to_stage_id,to_stage_name,entered_at,previous_entered_at,actor_id,follow_up_task_id)
    values(new.firm_id,new.id,new.pipeline_id,previous_id,previous_name,new.pipeline_stage_id,chosen.name,new.stage_entered_at,previous_at,auth.uid(),task_id);
  return new;
end $fn$;
revoke all on function private.record_crm_stage_history() from public,anon,authenticated;
create trigger record_crm_stage_history after insert or update on public.enquiries
for each row execute function private.record_crm_stage_history();
