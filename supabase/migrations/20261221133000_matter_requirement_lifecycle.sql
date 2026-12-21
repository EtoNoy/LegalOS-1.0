-- Persistent, matter-scoped requirement lifecycle for the deterministic Awareness Engine.
-- Requirements supplement existing tasks, events and registers; they do not replace them.

create unique index if not exists matter_events_id_matter_firm_unique_idx
  on public.matter_events (id, matter_id, firm_id);

create table public.matter_requirements (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  matter_event_id uuid,
  title text not null,
  description text,
  origin text not null default 'lawyer'
    check (origin in ('court_order','procedural_template','firm_template','lawyer','ai_suggestion','record_derived')),
  template_key text,
  template_version integer,
  applicability_state text not null default 'unassessed'
    check (applicability_state in ('unassessed','applicable','not_applicable')),
  activation_state text not null default 'not_triggered'
    check (activation_state in ('not_triggered','active')),
  progress_state text not null default 'not_started'
    check (progress_state in ('not_started','in_progress','waiting','completed','dismissed')),
  waiting_on text,
  expected_at timestamptz,
  due_at timestamptz,
  follow_up_at timestamptz,
  review_at timestamptz,
  assigned_to uuid references auth.users(id) on delete set null,
  resolution_note text,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matter_requirements_id_matter_firm_unique unique (id, matter_id, firm_id),
  constraint matter_requirements_matter_firm_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade,
  constraint matter_requirements_event_fk
    foreign key (matter_event_id, matter_id, firm_id)
    references public.matter_events(id, matter_id, firm_id)
    deferrable initially deferred,
  constraint matter_requirements_title_length
    check (char_length(btrim(title)) between 1 and 200),
  constraint matter_requirements_description_length
    check (description is null or char_length(description) <= 2000),
  constraint matter_requirements_waiting_on_length
    check (waiting_on is null or char_length(waiting_on) <= 200),
  constraint matter_requirements_resolution_note_length
    check (resolution_note is null or char_length(resolution_note) <= 4000),
  constraint matter_requirements_template_pair
    check ((template_key is null and template_version is null) or
      (template_key is not null and template_version > 0)),
  constraint matter_requirements_template_key_length
    check (template_key is null or char_length(btrim(template_key)) between 1 and 120),
  constraint matter_requirements_template_origin
    check (origin not in ('procedural_template','firm_template') or template_key is not null),
  constraint matter_requirements_dismissal_reason
    check (progress_state <> 'dismissed' or nullif(btrim(resolution_note), '') is not null),
  constraint matter_requirements_resolution_state
    check ((progress_state in ('completed','dismissed')) = (resolved_at is not null))
);

create unique index matter_requirements_template_event_unique_idx
  on public.matter_requirements (firm_id, matter_id, matter_event_id, template_key)
  where matter_event_id is not null and template_key is not null;
create unique index matter_requirements_template_matter_unique_idx
  on public.matter_requirements (firm_id, matter_id, template_key)
  where matter_event_id is null and template_key is not null;

create index matter_requirements_matter_state_idx
  on public.matter_requirements (firm_id, matter_id, applicability_state, activation_state, progress_state);
create index matter_requirements_attention_idx
  on public.matter_requirements (firm_id, assigned_to, due_at, follow_up_at, review_at)
  where applicability_state = 'applicable'
    and activation_state = 'active'
    and progress_state not in ('completed','dismissed');

create table public.matter_requirement_sources (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  requirement_id uuid not null,
  source_type text not null
    check (source_type in ('matter','client','matter_event','task','document','communication','disclosure_item','evidence_item')),
  source_record_id uuid not null,
  source_label text not null,
  linked_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint matter_requirement_sources_label_length
    check (char_length(btrim(source_label)) between 1 and 200),
  constraint matter_requirement_sources_unique
    unique (requirement_id, source_type, source_record_id),
  constraint matter_requirement_sources_requirement_fk
    foreign key (requirement_id, matter_id, firm_id)
    references public.matter_requirements(id, matter_id, firm_id) on delete cascade,
  constraint matter_requirement_sources_matter_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade
);
create index matter_requirement_sources_timeline_idx
  on public.matter_requirement_sources (firm_id, matter_id, requirement_id, created_at desc);

create table public.matter_requirement_history (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  matter_id uuid not null,
  requirement_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('created','updated','source_linked')),
  before_state jsonb,
  after_state jsonb not null check (jsonb_typeof(after_state) = 'object'),
  created_at timestamptz not null default now(),
  constraint matter_requirement_history_requirement_fk
    foreign key (requirement_id, matter_id, firm_id)
    references public.matter_requirements(id, matter_id, firm_id) on delete cascade,
  constraint matter_requirement_history_snapshot_check
    check (before_state is null or jsonb_typeof(before_state) = 'object')
);
create index matter_requirement_history_timeline_idx
  on public.matter_requirement_history (firm_id, matter_id, requirement_id, created_at desc, id desc);

alter table public.matter_requirements enable row level security;
alter table public.matter_requirement_sources enable row level security;
alter table public.matter_requirement_history enable row level security;
revoke all on public.matter_requirements, public.matter_requirement_sources,
  public.matter_requirement_history from anon;
grant select, insert, update on public.matter_requirements to authenticated;
grant select, insert on public.matter_requirement_sources to authenticated;
grant select on public.matter_requirement_history to authenticated;
grant all on public.matter_requirements, public.matter_requirement_sources,
  public.matter_requirement_history to service_role;

create or replace function public.validate_matter_requirement()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.firm_id is distinct from old.firm_id or new.matter_id is distinct from old.matter_id then
      raise exception 'A requirement cannot be moved to another matter or firm.' using errcode = '23514';
    end if;
    if new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
      raise exception 'Requirement creation details are immutable.' using errcode = '23514';
    end if;
  end if;
  if new.assigned_to is not null and not exists (
    select 1 from public.firm_memberships fm
    where fm.firm_id = new.firm_id and fm.user_id = new.assigned_to and fm.status = 'active'
  ) then
    raise exception 'The assigned person must be an active member of this firm.' using errcode = '23514';
  end if;
  if new.progress_state in ('completed','dismissed') then
    if tg_op = 'INSERT' or old.progress_state is distinct from new.progress_state then
      new.resolved_at := now();
      new.resolved_by := auth.uid();
    else
      new.resolved_at := old.resolved_at;
      new.resolved_by := old.resolved_by;
    end if;
  else
    new.resolved_at := null;
    new.resolved_by := null;
  end if;
  return new;
end;
$$;
revoke all on function public.validate_matter_requirement() from public, anon, authenticated;

create trigger matter_requirements_validate before insert or update on public.matter_requirements
  for each row execute function public.validate_matter_requirement();
create trigger matter_requirements_updated_at before update on public.matter_requirements
  for each row execute function public.set_updated_at();
create trigger zz_lock_matter_access_before_write before insert or update on public.matter_requirements
  for each row execute function public.lock_matter_access_for_write();

-- Typed source links are checked against the same firm and matter. Only a short
-- label is snapshotted; document and communication bodies are never copied.
create or replace function public.validate_matter_requirement_source()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.linked_by := auth.uid();
  new.created_at := now();
  if not public.is_firm_member(new.firm_id) or not public.can_access_matter(new.matter_id) then
    raise exception 'Matter not found or access is restricted.' using errcode = '42501';
  end if;
  case new.source_type
    when 'matter' then
      perform 1 from public.matters m
      where m.id = new.source_record_id and m.id = new.matter_id and m.firm_id = new.firm_id for share;
    when 'client' then
      perform 1 from public.clients c
      join public.matters m on m.client_id = c.id and m.firm_id = c.firm_id
      where c.id = new.source_record_id and m.id = new.matter_id and c.firm_id = new.firm_id
      for share of c, m;
    when 'matter_event' then
      perform 1 from public.matter_events e
      where e.id = new.source_record_id and e.matter_id = new.matter_id and e.firm_id = new.firm_id for share;
    when 'task' then
      perform 1 from public.tasks t
      where t.id = new.source_record_id and t.matter_id = new.matter_id and t.firm_id = new.firm_id for share;
    when 'document' then
      perform 1 from public.documents d
      where d.id = new.source_record_id and d.matter_id = new.matter_id and d.firm_id = new.firm_id for share;
    when 'communication' then
      perform 1 from public.communications c
      where c.id = new.source_record_id and c.matter_id = new.matter_id and c.firm_id = new.firm_id for share;
    when 'disclosure_item' then
      perform 1 from public.matter_disclosure_items d
      where d.id = new.source_record_id and d.matter_id = new.matter_id and d.firm_id = new.firm_id for share;
    when 'evidence_item' then
      perform 1 from public.matter_evidence_items e
      where e.id = new.source_record_id and e.matter_id = new.matter_id and e.firm_id = new.firm_id for share;
    else
      raise exception 'Unsupported requirement source type.' using errcode = '22023';
  end case;
  if not found then
    raise exception 'The source record does not belong to this matter and firm.' using errcode = '23503';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_matter_requirement_source() from public, anon, authenticated;

create trigger matter_requirement_sources_validate before insert on public.matter_requirement_sources
  for each row execute function public.validate_matter_requirement_source();
create trigger zz_lock_matter_access_before_write before insert on public.matter_requirement_sources
  for each row execute function public.lock_matter_access_for_write();

-- The history trigger records lifecycle snapshots but deliberately omits
-- descriptions and source contents to avoid duplicating privileged material.
create or replace function public.record_matter_requirement_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_snapshot jsonb;
  after_snapshot jsonb;
begin
  if tg_table_name = 'matter_requirement_sources' then
    after_snapshot := jsonb_build_object(
      'source_type', new.source_type,
      'source_record_id', new.source_record_id,
      'source_label', new.source_label
    );
    insert into public.matter_requirement_history
      (firm_id, matter_id, requirement_id, actor_id, event_type, after_state)
    values (new.firm_id, new.matter_id, new.requirement_id, auth.uid(), 'source_linked', after_snapshot);
    return new;
  end if;

  if tg_op = 'UPDATE' then
    before_snapshot := jsonb_build_object(
      'title', old.title, 'origin', old.origin,
      'applicability_state', old.applicability_state,
      'activation_state', old.activation_state, 'progress_state', old.progress_state,
      'waiting_on', old.waiting_on, 'expected_at', old.expected_at,
      'due_at', old.due_at, 'follow_up_at', old.follow_up_at, 'review_at', old.review_at,
      'assigned_to', old.assigned_to, 'resolved_at', old.resolved_at, 'resolved_by', old.resolved_by
    );
  end if;
  after_snapshot := jsonb_build_object(
    'title', new.title, 'origin', new.origin,
    'applicability_state', new.applicability_state,
    'activation_state', new.activation_state, 'progress_state', new.progress_state,
    'waiting_on', new.waiting_on, 'expected_at', new.expected_at,
    'due_at', new.due_at, 'follow_up_at', new.follow_up_at, 'review_at', new.review_at,
    'assigned_to', new.assigned_to, 'resolved_at', new.resolved_at, 'resolved_by', new.resolved_by
  );
  insert into public.matter_requirement_history
    (firm_id, matter_id, requirement_id, actor_id, event_type, before_state, after_state)
  values (new.firm_id, new.matter_id, new.id, auth.uid(),
    case when tg_op = 'INSERT' then 'created' else 'updated' end,
    before_snapshot, after_snapshot);
  return new;
end;
$$;
revoke all on function public.record_matter_requirement_history() from public, anon, authenticated;

create trigger matter_requirements_history after insert or update on public.matter_requirements
  for each row execute function public.record_matter_requirement_history();
create trigger matter_requirement_sources_history after insert on public.matter_requirement_sources
  for each row execute function public.record_matter_requirement_history();
create trigger audit_matter_requirements after insert or update or delete on public.matter_requirements
  for each row execute function public.write_audit_event();
create trigger audit_matter_requirement_sources after insert on public.matter_requirement_sources
  for each row execute function public.write_audit_event();

-- Each permissive policy independently checks firm membership and matter access.
create policy "Members read accessible matter requirements" on public.matter_requirements
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members create accessible matter requirements" on public.matter_requirements
  for insert to authenticated with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members update accessible matter requirements" on public.matter_requirements
  for update to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id))
  with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

create policy "Members read accessible requirement sources" on public.matter_requirement_sources
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members create accessible requirement sources" on public.matter_requirement_sources
  for insert to authenticated with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

create policy "Members read accessible requirement history" on public.matter_requirement_history
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

comment on table public.matter_requirements is
  'Matter-scoped operational requirements with independent applicability, activation, progress and timing states. Not a legal-readiness score.';
comment on table public.matter_requirement_sources is
  'Append-only typed links to existing matter records. Source labels preserve provenance; source content is not copied.';
comment on table public.matter_requirement_history is
  'Append-only requirement lifecycle snapshots written by a restricted database trigger.';
comment on column public.matter_requirements.expected_at is
  'Expected response or milestone time only; passing it does not create an overdue state.';
comment on column public.matter_requirements.due_at is
  'Explicit recorded due time. It may become overdue after this instant.';
comment on column public.matter_requirements.follow_up_at is
  'Explicit next follow-up time for a waiting or unresolved requirement.';
comment on column public.matter_requirements.review_at is
  'Explicit reassessment time for an unresolved requirement.';
