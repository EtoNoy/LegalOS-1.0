-- Court dates and defence matter fields.
-- Additive only: new table plus nullable/defaulted columns on matters.

alter table public.matters
  add column if not exists court text,
  add column if not exists charges text,
  add column if not exists bail_status text not null default 'n/a',
  add column if not exists legal_aid_status text not null default 'none',
  add column if not exists legal_aid_reference text,
  add column if not exists disclosure_status text not null default 'not_requested';

do $$ begin
  alter table public.matters add constraint matters_bail_status_check
    check (bail_status in ('n/a','bail','remand','none'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.matters add constraint matters_legal_aid_status_check
    check (legal_aid_status in ('none','applied','granted','refused'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.matters add constraint matters_disclosure_status_check
    check (disclosure_status in ('not_requested','requested','part_received','received'));
exception when duplicate_object then null; end $$;

create table if not exists public.matter_events (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  kind text not null default 'mention',
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  court text,
  location text,
  notes text,
  outcome text,
  status text not null default 'scheduled',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matter_events_kind_check check (kind in ('mention','hearing','sentence','bail','trial','conference','filing_deadline','disclosure_due','other')),
  constraint matter_events_status_check check (status in ('scheduled','adjourned','completed','vacated')),
  constraint matter_events_title_length check (char_length(title) between 1 and 200),
  constraint matter_events_end_after_start check (ends_at is null or ends_at >= starts_at),
  constraint matter_events_matter_firm_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);

create index if not exists matter_events_firm_start_idx on public.matter_events (firm_id, starts_at);
create index if not exists matter_events_matter_idx on public.matter_events (matter_id, starts_at);

alter table public.matter_events enable row level security;
revoke all on public.matter_events from anon;
grant select, insert, update, delete on public.matter_events to authenticated;
grant all on public.matter_events to service_role;

drop trigger if exists matter_events_updated_at on public.matter_events;
create trigger matter_events_updated_at before update on public.matter_events
  for each row execute function public.set_updated_at();
drop trigger if exists matter_events_lock_firm on public.matter_events;
create trigger matter_events_lock_firm before update on public.matter_events
  for each row execute function public.lock_firm_id();
drop trigger if exists audit_matter_events on public.matter_events;
create trigger audit_matter_events after insert or update or delete on public.matter_events
  for each row execute function public.write_audit_event();

-- Every active member can see and record dates (the whole point is that nothing is missed);
-- only owners and solicitors can delete one.
drop policy if exists "Members read" on public.matter_events;
create policy "Members read" on public.matter_events for select to authenticated
  using (public.is_firm_member(firm_id));
drop policy if exists "Members create" on public.matter_events;
create policy "Members create" on public.matter_events for insert to authenticated
  with check (public.is_firm_member(firm_id));
drop policy if exists "Members update" on public.matter_events;
create policy "Members update" on public.matter_events for update to authenticated
  using (public.is_firm_member(firm_id)) with check (public.is_firm_member(firm_id));
drop policy if exists "Lawyers delete" on public.matter_events;
create policy "Lawyers delete" on public.matter_events for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]));

-- Dates inherit the matter's ethical wall.
drop policy if exists "Matter event ethical wall" on public.matter_events;
create policy "Matter event ethical wall" on public.matter_events as restrictive for all to authenticated
  using (public.can_access_matter(matter_id))
  with check (public.can_access_matter(matter_id));
