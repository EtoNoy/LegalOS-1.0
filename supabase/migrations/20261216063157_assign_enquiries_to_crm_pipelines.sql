create or replace function public.create_default_crm_pipeline_for_firm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_pipeline_id uuid;
begin
  insert into public.crm_pipelines (firm_id, name, description, is_default, is_active)
  values (new.id, 'General enquiry pipeline', 'Default intake workflow. Adapt stages to your firm’s process.', true, true)
  returning id into new_pipeline_id;

  insert into public.crm_pipeline_stages
    (firm_id, pipeline_id, name, description, sort_order, colour, stage_type, is_entry_stage, is_terminal)
  values
    (new.id, new_pipeline_id, 'New enquiry', 'Received and awaiting initial review.', 0, 'blue', 'active', true, false),
    (new.id, new_pipeline_id, 'Initial review', 'Check practice fit, urgency and available information.', 1, 'violet', 'active', false, false),
    (new.id, new_pipeline_id, 'Contacted', 'The firm has attempted or made initial contact.', 2, 'amber', 'active', false, false),
    (new.id, new_pipeline_id, 'Consultation booked', 'A consultation has been arranged.', 3, 'blue', 'active', false, false),
    (new.id, new_pipeline_id, 'Accepted', 'The firm has accepted the engagement.', 4, 'green', 'won', false, true),
    (new.id, new_pipeline_id, 'Not proceeding', 'The enquiry has been closed without engagement.', 5, 'red', 'lost', false, true);
  return new;
end;
$$;

revoke all on function public.create_default_crm_pipeline_for_firm() from public, anon, authenticated;
drop trigger if exists firms_create_default_crm_pipeline on public.firms;
create trigger firms_create_default_crm_pipeline
after insert on public.firms
for each row execute function public.create_default_crm_pipeline_for_firm();

alter table public.enquiries
  add column if not exists pipeline_id uuid,
  add column if not exists pipeline_stage_id uuid;

update public.enquiries e
set pipeline_id = p.id,
    pipeline_stage_id = s.id
from public.crm_pipelines p
join public.crm_pipeline_stages s on s.pipeline_id = p.id and s.firm_id = p.firm_id
where e.firm_id = p.firm_id
  and p.is_default
  and s.name = case e.status
    when 'new' then 'New enquiry'
    when 'contacted' then 'Contacted'
    when 'consultation_booked' then 'Consultation booked'
    when 'converted' then 'Accepted'
    when 'declined' then 'Not proceeding'
    else 'New enquiry'
  end
  and (e.pipeline_id is null or e.pipeline_stage_id is null);

do $$
begin
  if exists (select 1 from public.enquiries where pipeline_id is null or pipeline_stage_id is null) then
    raise exception 'CRM pipeline backfill failed: one or more enquiries could not be assigned to a default stage.';
  end if;
end;
$$;

alter table public.enquiries
  alter column pipeline_id set not null,
  alter column pipeline_stage_id set not null,
  add constraint enquiries_pipeline_firm_fkey
    foreign key (pipeline_id, firm_id) references public.crm_pipelines(id, firm_id),
  add constraint enquiries_pipeline_stage_firm_fkey
    foreign key (pipeline_stage_id, pipeline_id, firm_id) references public.crm_pipeline_stages(id, pipeline_id, firm_id);

create index if not exists enquiries_pipeline_stage_idx
  on public.enquiries(firm_id, pipeline_id, pipeline_stage_id, created_at desc);
