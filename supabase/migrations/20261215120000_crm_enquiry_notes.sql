-- Firm-visible, append-only internal notes attached to an enquiry.
-- Add the composite key needed to enforce that a note and enquiry belong to the same firm.
alter table public.enquiries add constraint enquiries_id_firm_unique unique (id, firm_id);

create table public.crm_enquiry_notes (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  enquiry_id uuid not null,
  author_id uuid not null references auth.users(id),
  body text not null check (length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  constraint crm_enquiry_notes_enquiry_firm_fkey
    foreign key (enquiry_id, firm_id) references public.enquiries(id, firm_id) on delete cascade
);
create index crm_enquiry_notes_enquiry_created_idx on public.crm_enquiry_notes (firm_id, enquiry_id, created_at desc);
alter table public.crm_enquiry_notes enable row level security;
grant select, insert on public.crm_enquiry_notes to authenticated;
grant all on public.crm_enquiry_notes to service_role;
create policy "Firm members read enquiry notes" on public.crm_enquiry_notes for select to authenticated
  using (public.is_firm_member(firm_id));
create policy "Firm members add enquiry notes" on public.crm_enquiry_notes for insert to authenticated
  with check (public.is_firm_member(firm_id) and author_id = auth.uid());
