-- Matter-level disclosure register.
-- Each prosecution/police/court disclosure request is tracked independently.
create table if not exists public.matter_disclosure_items (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  title text not null,
  description text,
  source text not null default 'prosecution',
  status text not null default 'requested',
  requested_on date not null default current_date,
  due_on date,
  received_on date,
  document_id uuid,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matter_disclosure_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint matter_disclosure_description_length check (description is null or char_length(description) <= 2000),
  constraint matter_disclosure_notes_length check (notes is null or char_length(notes) <= 4000),
  constraint matter_disclosure_source_check check (source in ('prosecution','police','court','other')),
  constraint matter_disclosure_status_check check (status in ('requested','part_received','received','not_available','not_required')),
  constraint matter_disclosure_date_order check (due_on is null or due_on >= requested_on),
  constraint matter_disclosure_received_date_check check (received_on is null or received_on >= requested_on),
  constraint matter_disclosure_matter_firm_fk foreign key (matter_id, firm_id)
    references public.matters(id, firm_id) on delete cascade,
  constraint matter_disclosure_document_firm_fk foreign key (document_id, firm_id)
    references public.documents(id, firm_id) on delete set null (document_id)
);

create index if not exists matter_disclosure_matter_status_due_idx
  on public.matter_disclosure_items (firm_id, matter_id, status, due_on);
create index if not exists matter_disclosure_received_idx
  on public.matter_disclosure_items (firm_id, matter_id, received_on desc, created_at desc);

alter table public.matter_disclosure_items enable row level security;
revoke all on public.matter_disclosure_items from anon;
grant select, insert, update, delete on public.matter_disclosure_items to authenticated;
grant all on public.matter_disclosure_items to service_role;

drop trigger if exists matter_disclosure_updated_at on public.matter_disclosure_items;
create trigger matter_disclosure_updated_at before update on public.matter_disclosure_items
  for each row execute function public.set_updated_at();
drop trigger if exists matter_disclosure_lock_firm on public.matter_disclosure_items;
create trigger matter_disclosure_lock_firm before update on public.matter_disclosure_items
  for each row execute function public.lock_firm_id();
drop trigger if exists audit_matter_disclosure_items on public.matter_disclosure_items;
create trigger audit_matter_disclosure_items after insert or update or delete on public.matter_disclosure_items
  for each row execute function public.write_audit_event();

drop policy if exists "Matter disclosure members read" on public.matter_disclosure_items;
create policy "Matter disclosure members read" on public.matter_disclosure_items for select to authenticated
  using (public.is_firm_member(firm_id));
drop policy if exists "Matter disclosure members create" on public.matter_disclosure_items;
create policy "Matter disclosure members create" on public.matter_disclosure_items for insert to authenticated
  with check (public.is_firm_member(firm_id));
drop policy if exists "Matter disclosure members update" on public.matter_disclosure_items;
create policy "Matter disclosure members update" on public.matter_disclosure_items for update to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));
drop policy if exists "Matter disclosure lawyers delete" on public.matter_disclosure_items;
create policy "Matter disclosure lawyers delete" on public.matter_disclosure_items for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]));

-- Restrictive policy preserves the matter ethical wall even when broad firm policies exist.
drop policy if exists "Matter disclosure ethical wall" on public.matter_disclosure_items;
create policy "Matter disclosure ethical wall" on public.matter_disclosure_items as restrictive for all to authenticated
  using (public.can_access_matter(matter_id))
  with check (public.can_access_matter(matter_id));

comment on table public.matter_disclosure_items is
  'Per-matter register of disclosure requests and productions. Metadata only; document content remains in private document storage.';
