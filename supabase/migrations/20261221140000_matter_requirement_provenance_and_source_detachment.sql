-- Add explicit per-field timing provenance and safe source-link correction.
-- This is forward-only: the initial requirement lifecycle migration remains immutable.

alter table public.matter_requirements
  add column timing_sources jsonb not null default '{}'::jsonb,
  add column time_zone text;

alter table public.matter_requirements
  add constraint matter_requirements_timing_sources_check check (
    jsonb_typeof(timing_sources) = 'object'
    and timing_sources - array['expected_at','due_at','follow_up_at','review_at'] = '{}'::jsonb
    and coalesce(timing_sources->>'expected_at','') in ('','court_order','procedural_rule','firm_workflow','lawyer_set','expected_response','ai_estimate')
    and coalesce(timing_sources->>'due_at','') in ('','court_order','procedural_rule','firm_workflow','lawyer_set','expected_response','ai_estimate')
    and coalesce(timing_sources->>'follow_up_at','') in ('','court_order','procedural_rule','firm_workflow','lawyer_set','expected_response','ai_estimate')
    and coalesce(timing_sources->>'review_at','') in ('','court_order','procedural_rule','firm_workflow','lawyer_set','expected_response','ai_estimate')
  ),
  add constraint matter_requirements_time_zone_length
    check (time_zone is null or char_length(time_zone) between 1 and 100);

alter table public.matter_requirement_sources
  add column detached_at timestamptz,
  add column detached_by uuid references auth.users(id) on delete set null,
  add constraint matter_requirement_sources_detach_pair
    check ((detached_at is null) = (detached_by is null));

alter table public.matter_requirement_sources
  drop constraint matter_requirement_sources_unique;

create unique index matter_requirement_sources_active_unique_idx
  on public.matter_requirement_sources (requirement_id, source_type, source_record_id)
  where detached_at is null;

grant update (detached_at) on public.matter_requirement_sources to authenticated;

-- A requirement can be resolved only by a state transition. Creation identity
-- and resolution timestamps are server-stamped and cannot be forged by clients.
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

  if new.time_zone is not null and not exists (
    select 1 from pg_catalog.pg_timezone_names z where z.name = new.time_zone
  ) then
    raise exception 'Choose a valid IANA time zone.' using errcode = '22023';
  end if;

  if new.assigned_to is not null and not exists (
    select 1 from public.firm_memberships fm
    where fm.firm_id = new.firm_id and fm.user_id = new.assigned_to and fm.status = 'active'
  ) then
    raise exception 'The assigned person must be an active member of this firm.' using errcode = '23514';
  end if;

  if new.progress_state in ('completed','dismissed') then
    if tg_op = 'INSERT' then
      new.resolved_at := now();
      new.resolved_by := auth.uid();
    elsif old.progress_state is distinct from new.progress_state then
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

-- Link identity is immutable. A mistaken active link can be detached once;
-- a corrected link is a new row, preserving the full provenance trail.
create or replace function public.validate_matter_requirement_source()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.detached_at is not null then
      raise exception 'A detached source link cannot be changed again.' using errcode = '23514';
    end if;
    if new.firm_id is distinct from old.firm_id
      or new.matter_id is distinct from old.matter_id
      or new.requirement_id is distinct from old.requirement_id
      or new.source_type is distinct from old.source_type
      or new.source_record_id is distinct from old.source_record_id
      or new.source_label is distinct from old.source_label
      or new.linked_by is distinct from old.linked_by
      or new.created_at is distinct from old.created_at
      or new.detached_at is null then
      raise exception 'Source provenance is immutable; an active link may only be detached.' using errcode = '23514';
    end if;
    new.detached_at := now();
    new.detached_by := auth.uid();
    return new;
  end if;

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

drop trigger if exists matter_requirement_sources_validate on public.matter_requirement_sources;
create trigger matter_requirement_sources_validate before insert or update on public.matter_requirement_sources
  for each row execute function public.validate_matter_requirement_source();
drop trigger if exists zz_lock_matter_access_before_write on public.matter_requirement_sources;
create trigger zz_lock_matter_access_before_write before insert or update on public.matter_requirement_sources
  for each row execute function public.lock_matter_access_for_write();

alter table public.matter_requirement_history
  drop constraint matter_requirement_history_event_type_check;
alter table public.matter_requirement_history
  add constraint matter_requirement_history_event_type_check
  check (event_type in ('created','updated','source_linked','source_detached'));

create or replace function public.record_matter_requirement_history()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_snapshot jsonb;
  after_snapshot jsonb;
begin
  if tg_table_name = 'matter_requirement_sources' then
    if tg_op = 'UPDATE' then
      before_snapshot := jsonb_build_object(
        'source_type', old.source_type, 'source_record_id', old.source_record_id,
        'source_label', old.source_label, 'detached_at', old.detached_at
      );
      after_snapshot := jsonb_build_object(
        'source_type', new.source_type, 'source_record_id', new.source_record_id,
        'source_label', new.source_label, 'detached_at', new.detached_at,
        'detached_by', new.detached_by
      );
      insert into public.matter_requirement_history
        (firm_id, matter_id, requirement_id, actor_id, event_type, before_state, after_state)
      values (new.firm_id, new.matter_id, new.requirement_id, auth.uid(),
        'source_detached', before_snapshot, after_snapshot);
    else
      after_snapshot := jsonb_build_object(
        'source_type', new.source_type,
        'source_record_id', new.source_record_id,
        'source_label', new.source_label
      );
      insert into public.matter_requirement_history
        (firm_id, matter_id, requirement_id, actor_id, event_type, after_state)
      values (new.firm_id, new.matter_id, new.requirement_id, auth.uid(),
        'source_linked', after_snapshot);
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    before_snapshot := jsonb_build_object(
      'title', old.title, 'origin', old.origin,
      'applicability_state', old.applicability_state,
      'activation_state', old.activation_state, 'progress_state', old.progress_state,
      'waiting_on', old.waiting_on, 'expected_at', old.expected_at,
      'due_at', old.due_at, 'follow_up_at', old.follow_up_at, 'review_at', old.review_at,
      'timing_sources', old.timing_sources, 'time_zone', old.time_zone,
      'assigned_to', old.assigned_to, 'resolved_at', old.resolved_at, 'resolved_by', old.resolved_by
    );
  end if;
  after_snapshot := jsonb_build_object(
    'title', new.title, 'origin', new.origin,
    'applicability_state', new.applicability_state,
    'activation_state', new.activation_state, 'progress_state', new.progress_state,
    'waiting_on', new.waiting_on, 'expected_at', new.expected_at,
    'due_at', new.due_at, 'follow_up_at', new.follow_up_at, 'review_at', new.review_at,
    'timing_sources', new.timing_sources, 'time_zone', new.time_zone,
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

drop trigger if exists matter_requirement_sources_history on public.matter_requirement_sources;
create trigger matter_requirement_sources_history after insert or update on public.matter_requirement_sources
  for each row execute function public.record_matter_requirement_history();

create policy "Members detach accessible requirement sources"
  on public.matter_requirement_sources for update to authenticated
  using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id) and detached_at is null)
  with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id) and detached_at is not null);

comment on column public.matter_requirements.timing_sources is
  'Per-field provenance for recorded timing values; it does not imply that the underlying date is legally correct.';
comment on column public.matter_requirements.time_zone is
  'Optional IANA time zone used to interpret/display local wall-clock timing; timestamptz values remain absolute instants.';
comment on table public.matter_requirement_sources is
  'Typed links to existing matter records. Link identity is immutable; authorised users may soft-detach an active link. Source labels preserve provenance; source content is not copied.';
