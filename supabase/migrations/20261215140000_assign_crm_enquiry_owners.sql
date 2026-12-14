-- Track a responsible firm member for each CRM enquiry.
alter table public.enquiries add column assigned_to uuid;
alter table public.enquiries add constraint enquiries_assigned_to_fkey
  foreign key (assigned_to) references public.profiles(id) on delete set null;
create index enquiries_firm_assigned_to_idx on public.enquiries (firm_id, assigned_to) where assigned_to is not null;
comment on column public.enquiries.assigned_to is 'Active firm member responsible for progressing this enquiry; null means unassigned.';
