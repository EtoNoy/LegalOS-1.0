alter table public.enquiries
  add column if not exists lead_source text not null default 'other',
  add column if not exists referral_details text,
  add column if not exists urgency text not null default 'normal',
  add column if not exists conflict_check_status text not null default 'not_started',
  add column if not exists consultation_at timestamptz;

alter table public.enquiries
  add constraint enquiries_lead_source_check
    check (lead_source in ('website','phone','email','referral','repeat_client','walk_in','other')),
  add constraint enquiries_urgency_check
    check (urgency in ('low','normal','high','urgent')),
  add constraint enquiries_conflict_check_status_check
    check (conflict_check_status in ('not_started','in_progress','clear','potential_conflict','conflict'));
