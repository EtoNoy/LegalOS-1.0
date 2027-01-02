-- CRM intake details, append-only communication outcomes, personal saved views and aggregate reporting.
alter table public.enquiries
  add column preferred_contact text not null default 'unspecified' check (preferred_contact in ('unspecified','phone','email','sms','other')),
  add column jurisdiction text check (length(jurisdiction)<=120),
  add column key_date date,
  add column qualification_status text not null default 'unassessed' check (qualification_status in ('unassessed','needs_information','qualified','not_suitable')),
  add column qualification_notes text check (length(qualification_notes)<=2000);
comment on column public.enquiries.key_date is 'Reported potential key date for intake triage, not a verified legal deadline.';
alter table public.crm_enquiry_notes
  add column channel text not null default 'internal_note' check (channel in ('internal_note','phone','email','meeting','sms','other')),
  add column direction text not null default 'internal' check (direction in ('internal','incoming','outgoing')),
  add column outcome text not null default 'not_applicable' check (outcome in ('not_applicable','reached','no_answer','message_left','response_received','follow_up_required','appointment_booked','other')),
  add column occurred_at timestamptz,
  add constraint enquiry_note_channel_direction_check check (
    (channel='internal_note' and direction='internal' and outcome='not_applicable') or
    (channel<>'internal_note' and direction in ('incoming','outgoing'))
  );
comment on column public.crm_enquiry_notes.occurred_at is 'Reported actual contact time; NULL for historical notes or when not supplied.';

create table public.crm_saved_views (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('clients','enquiries')),
  filters jsonb not null check (jsonb_typeof(filters)='object' and octet_length(filters::text)<=4096),
  created_at timestamptz not null default now()
);
create unique index crm_saved_views_unique_name on public.crm_saved_views(firm_id,user_id,kind,lower(btrim(name)));
alter table public.crm_saved_views enable row level security;
revoke all on table public.crm_saved_views from anon,public,authenticated;
grant select,insert,delete on table public.crm_saved_views to authenticated;
create policy crm_saved_views_personal_read on public.crm_saved_views for select to authenticated
  using (user_id=(select auth.uid()) and public.is_firm_member(firm_id));
create policy crm_saved_views_personal_insert on public.crm_saved_views for insert to authenticated
  with check (user_id=(select auth.uid()) and public.is_firm_member(firm_id));
create policy crm_saved_views_personal_delete on public.crm_saved_views for delete to authenticated
  using (user_id=(select auth.uid()) and public.is_firm_member(firm_id));

create function public.crm_pipeline_insights(_firm_id uuid,_pipeline_id uuid,_days integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $fn$
declare result jsonb;
begin
  if not coalesce(public.is_firm_member(_firm_id),false) then raise exception 'Active firm membership required.' using errcode='42501';end if;
  if _days is null or _days not between 7 and 365 then raise exception 'Choose a report period of 7 to 365 days.';end if;
  if not exists(select 1 from public.crm_pipelines where id=_pipeline_id and firm_id=_firm_id) then raise exception 'Pipeline not found in this firm.';end if;
  with records as materialized (
    select e.status,e.lead_source,e.pipeline_stage_id,e.stage_entered_at,e.review_at,e.assigned_to,e.created_at,
      e.qualificatioN_status
    from public.enquiries e where e.firm_id=_firm_id and e.pipeline_id=_pipeline_id
  ), cohort as (
    select * from records where created_at>=now()-make_interval(days=>_days) and created_at<=now()
  ), sources as (
    select lead_source as source,count(*) as received,
      count(*) filter(where status='converted') as converted,
      count(*) filter(where status='declined') as declined
    from cohort group by lead_source
  ), workload as (
    select s.id,s.name,s.stage_type,s.sort_order,s.target_days,
      count(r.pipeline_stage_id) as total,
      count(r.pipeline_stage_id) filter(where r.status not in ('converted','declined')) as open,
      count(r.stage_entered_at) filter(where r.status not in ('converted','declined')) as known_age,
      count(r.pipeline_stage_id) filter(where r.status not in ('converted','declined') and s.stage_type='active'
        and r.stage_entered_at<=now()-make_interval(days=>s.target_days)) as over_target,
      count(r.pipeline_stage_id) filter(where r.status not in ('converted','declined') and r.review_at<=now()) as review_due,
      count(r.pipeline_stage_id) filter(where r.status not in ('converted','declined') and r.assigned_to is null) as unassigned,
      round((percentile_cont(0.5) within group(order by extract(epoch from (now()-r.stage_entered_at))/3600)
        filter(where r.status not in ('converted','declined') and r.stage_entered_at is not null))::numeric,1) as median_hours
    from public.crm_pipeline_stages s left join records r on r.pipeline_stage_id=s.id
    where s.firm_id=_firm_id and s.pipeline_id=_pipeline_id
    group by s.id,s.name,s.stage_type,s.sort_order,s.target_days
  )
  select jsonb_build_object(
    'days',_days,'received',(select count(*) from cohort),
    'converted',(select count(*) from cohort where status='converted'),
    'declined',(select count(*) from cohort where status='declined'),
    'open',(select count(*) from cohort where status not in ('converted','declined')),
    'qualificationNeeded',(select count(*) from records where status not in ('converted','declined') and qualification_status in ('unassessed','needs_information')),
    'sources',coalesce((select jsonb_agg(to_jsonb(s) order by s.received desc,s.source) from sources s),'[]'),
    'stages',coalesce((select jsonb_agg(to_jsonb(w) order by w.sort_order) from workload w),'[]')
  ) into result;
  return result;
end $fn$;
revoke all on function public.crm_pipeline_insights(uuid,uuid,integer) from public,anon;
grant execute on function public.crm_pipeline_insights(uuid,uuid,integer) to authenticated;
