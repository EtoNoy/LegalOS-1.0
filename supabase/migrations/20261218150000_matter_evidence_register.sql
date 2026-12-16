-- Evidence register and append-only chain-of-custody history.
create table if not exists public.matter_evidence_items (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  exhibit_reference text,
  title text not null,
  evidence_type text not null default 'other',
  source_name text,
  source_reference text,
  obtained_on date,
  received_by uuid default auth.uid() references auth.users(id) on delete set null,
  document_id uuid,
  description text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint evidence_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint evidence_exhibit_length check (exhibit_reference is null or char_length(exhibit_reference) <= 100),
  constraint evidence_source_name_length check (source_name is null or char_length(source_name) <= 200),
  constraint evidence_source_reference_length check (source_reference is null or char_length(source_reference) <= 200),
  constraint evidence_description_length check (description is null or char_length(description) <= 4000),
  constraint evidence_type_check check (evidence_type in ('document','photograph','video','audio','physical','digital','forensic','other')),
  constraint evidence_item_matter_firm_unique unique (id, matter_id, firm_id),
  constraint evidence_matter_firm_fk foreign key (matter_id, firm_id)
    references public.matters(id, firm_id) on delete cascade,
  constraint evidence_document_firm_fk foreign key (document_id, firm_id)
    references public.documents(id, firm_id) on delete set null (document_id)
);

create index if not exists matter_evidence_matter_idx
  on public.matter_evidence_items (firm_id, matter_id, created_at desc);
create index if not exists matter_evidence_exhibit_idx
  on public.matter_evidence_items (firm_id, matter_id, lower(exhibit_reference))
  where exhibit_reference is not null;
create unique index if not exists matter_evidence_exhibit_unique_idx
  on public.matter_evidence_items (firm_id, matter_id, lower(exhibit_reference))
  where exhibit_reference is not null;

create table if not exists public.matter_evidence_custody_events (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  evidence_id uuid not null,
  event_type text not null,
  occurred_at timestamptz not null default now(),
  from_person text,
  to_person text,
  location text,
  notes text,
  recorded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint evidence_custody_type_check check (event_type in ('received','transferred','inspected','copied','stored','released','returned','other')),
  constraint evidence_custody_people_length check (
    (from_person is null or char_length(from_person) <= 200) and
    (to_person is null or char_length(to_person) <= 200) and
    (location is null or char_length(location) <= 300)
  ),
  constraint evidence_custody_notes_length check (notes is null or char_length(notes) <= 4000),
  constraint evidence_custody_item_fk foreign key (evidence_id, matter_id, firm_id)
    references public.matter_evidence_items(id, matter_id, firm_id) on delete cascade
);

create index if not exists matter_evidence_custody_timeline_idx
  on public.matter_evidence_custody_events (firm_id, evidence_id, occurred_at desc, id desc);

alter table public.matter_evidence_items enable row level security;
alter table public.matter_evidence_custody_events enable row level security;
revoke all on public.matter_evidence_items, public.matter_evidence_custody_events from anon;
grant select, insert, update, delete on public.matter_evidence_items to authenticated;
grant select, insert on public.matter_evidence_custody_events to authenticated;
grant all on public.matter_evidence_items, public.matter_evidence_custody_events to service_role;

drop trigger if exists matter_evidence_updated_at on public.matter_evidence_items;
create trigger matter_evidence_updated_at before update on public.matter_evidence_items
  for each row execute function public.set_updated_at();
drop trigger if exists matter_evidence_lock_firm on public.matter_evidence_items;
create trigger matter_evidence_lock_firm before update on public.matter_evidence_items
  for each row execute function public.lock_firm_id();
drop trigger if exists audit_matter_evidence_items on public.matter_evidence_items;
create trigger audit_matter_evidence_items after insert or update or delete on public.matter_evidence_items
  for each row execute function public.write_audit_event();
drop trigger if exists audit_matter_evidence_custody_events on public.matter_evidence_custody_events;
create trigger audit_matter_evidence_custody_events after insert on public.matter_evidence_custody_events
  for each row execute function public.write_audit_event();

drop policy if exists "Evidence members read" on public.matter_evidence_items;
create policy "Evidence members read" on public.matter_evidence_items for select to authenticated
  using (public.is_firm_member(firm_id));
drop policy if exists "Evidence members create" on public.matter_evidence_items;
create policy "Evidence members create" on public.matter_evidence_items for insert to authenticated
  with check (public.is_firm_member(firm_id));
drop policy if exists "Evidence members update" on public.matter_evidence_items;
create policy "Evidence members update" on public.matter_evidence_items for update to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));
drop policy if exists "Evidence lawyers delete" on public.matter_evidence_items;
create policy "Evidence lawyers delete" on public.matter_evidence_items for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]));
drop policy if exists "Evidence ethical wall" on public.matter_evidence_items;
create policy "Evidence ethical wall" on public.matter_evidence_items as restrictive for all to authenticated
  using (public.can_access_matter(matter_id)) with check (public.can_access_matter(matter_id));

drop policy if exists "Evidence custody members read" on public.matter_evidence_custody_events;
create policy "Evidence custody members read" on public.matter_evidence_custody_events for select to authenticated
  using (public.is_firm_member(firm_id));
drop policy if exists "Evidence custody members create" on public.matter_evidence_custody_events;
create policy "Evidence custody members create" on public.matter_evidence_custody_events for insert to authenticated
  with check (public.is_firm_member(firm_id));
drop policy if exists "Evidence custody ethical wall" on public.matter_evidence_custody_events;
create policy "Evidence custody ethical wall" on public.matter_evidence_custody_events as restrictive for all to authenticated
  using (public.can_access_matter(matter_id)) with check (public.can_access_matter(matter_id));

comment on table public.matter_evidence_items is 'Matter-scoped evidence index. Original files remain in the private document system.';
comment on table public.matter_evidence_custody_events is 'Append-only evidence handling history; authenticated users may read and append but cannot update or delete events.';
