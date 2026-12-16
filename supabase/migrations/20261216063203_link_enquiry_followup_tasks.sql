-- Link follow-up tasks directly to the enquiry they are intended to progress.
alter table public.tasks add column enquiry_id uuid;
alter table public.tasks add constraint tasks_enquiry_id_firm_id_fkey
  foreign key (enquiry_id, firm_id) references public.enquiries(id, firm_id) on delete set null (enquiry_id);
create index tasks_enquiry_idx on public.tasks (firm_id, enquiry_id) where enquiry_id is not null;
comment on column public.tasks.enquiry_id is 'Optional enquiry context for intake and follow-up tasks.';
