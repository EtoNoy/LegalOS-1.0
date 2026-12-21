-- Record explicit lawyer decisions when a firm template changes or removes an item.
-- Original template identity remains immutable; review state records which later
-- published version the lawyer considered and what they chose to do.

alter table public.matter_requirements
  add column template_id uuid,
  add column template_reviewed_version integer,
  add column template_review_decision text,
  add column template_reviewed_at timestamptz,
  add column template_reviewed_by uuid references auth.users(id) on delete set null;

update public.matter_requirements r
set template_id = matched.id
from lateral (
  select t.id
  from public.firm_requirement_templates t
  where t.firm_id = r.firm_id
    and r.template_key like t.template_key || '.%'
  order by char_length(t.template_key) desc
  limit 1
) matched
where r.origin = 'firm_template' and r.template_id is null;

alter table public.matter_requirements
  add constraint matter_requirements_template_identity_fk
    foreign key (template_id, firm_id)
    references public.firm_requirement_templates(id, firm_id) on delete restrict,
  add constraint matter_requirements_template_origin_check
    check (
      (origin = 'firm_template' and template_id is not null and template_key is not null and template_version is not null)
      or (origin <> 'firm_template' and template_id is null)
    ),
  add constraint matter_requirements_template_review_version_check
    check (
      (template_reviewed_version is null and template_review_decision is null
        and template_reviewed_at is null and template_reviewed_by is null)
      or (template_reviewed_version is not null and template_version is not null
        and template_reviewed_version >= template_version
        and template_review_decision in ('kept_current','updated_to_template','retained_removed','marked_not_applicable')
        and template_reviewed_at is not null and template_reviewed_by is not null)
    );

create index matter_requirements_template_review_idx
  on public.matter_requirements (firm_id, matter_id, template_id, template_reviewed_version)
  where template_id is not null;

create or replace function private.validate_matter_requirement_template_review()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.template_reviewed_version is not null or new.template_review_decision is not null
      or new.template_reviewed_at is not null or new.template_reviewed_by is not null then
      raise exception 'Template review decisions must be recorded through the review workflow.' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.template_id is distinct from old.template_id then
    raise exception 'Requirement template identity is immutable.' using errcode = '23514';
  end if;

  if current_user = 'authenticated' and (
    new.template_reviewed_version is distinct from old.template_reviewed_version
    or new.template_review_decision is distinct from old.template_review_decision
    or new.template_reviewed_at is distinct from old.template_reviewed_at
    or new.template_reviewed_by is distinct from old.template_reviewed_by
  ) then
    raise exception 'Template reconciliation decisions must use the lawyer review workflow.' using errcode = '42501';
  end if;

  if new.template_reviewed_version is distinct from old.template_reviewed_version
    or new.template_review_decision is distinct from old.template_review_decision then
    if new.template_reviewed_version is null or new.template_review_decision is null then
      raise exception 'A template review decision requires a version and decision.' using errcode = '23514';
    end if;
    if new.template_reviewed_version <= coalesce(old.template_reviewed_version, old.template_version) then
      raise exception 'Template review versions must move forward.' using errcode = '23514';
    end if;
    new.template_reviewed_at := now();
    new.template_reviewed_by := auth.uid();
  else
    new.template_reviewed_at := old.template_reviewed_at;
    new.template_reviewed_by := old.template_reviewed_by;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_matter_requirement_template_review() from public, anon, authenticated;

create trigger matter_requirements_template_review
  before insert or update on public.matter_requirements
  for each row execute function private.validate_matter_requirement_template_review();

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
        'source_type', new.source_type, 'source_record_id', new.source_record_id,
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
      'title', old.title, 'description', old.description, 'matter_event_id', old.matter_event_id,
      'origin', old.origin, 'template_id', old.template_id, 'template_key', old.template_key,
      'template_version', old.template_version, 'template_reviewed_version', old.template_reviewed_version,
      'template_review_decision', old.template_review_decision,
      'template_reviewed_at', old.template_reviewed_at, 'template_reviewed_by', old.template_reviewed_by,
      'applicability_state', old.applicability_state, 'activation_state', old.activation_state,
      'progress_state', old.progress_state, 'resolution_note', old.resolution_note,
      'waiting_on', old.waiting_on, 'expected_at', old.expected_at, 'due_at', old.due_at,
      'follow_up_at', old.follow_up_at, 'review_at', old.review_at, 'timing_sources', old.timing_sources,
      'time_zone', old.time_zone, 'assigned_to', old.assigned_to,
      'resolved_at', old.resolved_at, 'resolved_by', old.resolved_by
    );
  end if;
  after_snapshot := jsonb_build_object(
    'title', new.title, 'description', new.description, 'matter_event_id', new.matter_event_id,
    'origin', new.origin, 'template_id', new.template_id, 'template_key', new.template_key,
    'template_version', new.template_version, 'template_reviewed_version', new.template_reviewed_version,
    'template_review_decision', new.template_review_decision,
    'template_reviewed_at', new.template_reviewed_at, 'template_reviewed_by', new.template_reviewed_by,
    'applicability_state', new.applicability_state, 'activation_state', new.activation_state,
    'progress_state', new.progress_state, 'resolution_note', new.resolution_note,
    'waiting_on', new.waiting_on, 'expected_at', new.expected_at, 'due_at', new.due_at,
    'follow_up_at', new.follow_up_at, 'review_at', new.review_at, 'timing_sources', new.timing_sources,
    'time_zone', new.time_zone, 'assigned_to', new.assigned_to,
    'resolved_at', new.resolved_at, 'resolved_by', new.resolved_by
  );
  insert into public.matter_requirement_history
    (firm_id, matter_id, requirement_id, actor_id, event_type, before_state, after_state)
  values (new.firm_id, new.matter_id, new.id, auth.uid(),
    case when tg_op = 'INSERT' then 'created' else 'updated' end,
    before_snapshot, after_snapshot);
  return new;
end;
$$;

create or replace function public.apply_firm_requirement_template_version(
  _firm_id uuid, _matter_id uuid, _matter_event_id uuid,
  _template_id uuid, _version integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  template_row public.firm_requirement_templates%rowtype;
  version_row public.firm_requirement_template_versions%rowtype;
  item jsonb;
  item_key text;
  requirement_id uuid;
  existing_row record;
  inserted_count integer := 0;
  existing_count integer := 0;
  changed_items jsonb := '[]'::jsonb;
  removed_items jsonb := '[]'::jsonb;
  inserted_ids jsonb := '[]'::jsonb;
  result_summary jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  perform 1 from public.firm_memberships fm
    where fm.firm_id = _firm_id and fm.user_id = auth.uid()
      and fm.role in ('owner','solicitor') and fm.status = 'active'
    for share;
  if not found then
    raise exception 'An active owner or solicitor membership is required.' using errcode = '42501';
  end if;

  perform 1 from public.matters m
    where m.id = _matter_id and m.firm_id = _firm_id
    for share;
  if not found or not public.can_access_matter(_matter_id) then
    raise exception 'Matter not found or access is restricted.' using errcode = '42501';
  end if;

  select * into template_row
    from public.firm_requirement_templates t
    where t.id = _template_id and t.firm_id = _firm_id
    for share;
  if not found or template_row.status <> 'active' or template_row.current_version is distinct from _version then
    raise exception 'Only the current published version of an active firm template can be applied.' using errcode = '23514';
  end if;

  select * into version_row
    from public.firm_requirement_template_versions v
    where v.template_id = _template_id and v.firm_id = _firm_id
      and v.version = _version and v.status = 'published';
  if not found then
    raise exception 'The published template version could not be found.' using errcode = '23503';
  end if;

  perform 1 from public.matter_events e
    where e.id = _matter_event_id and e.matter_id = _matter_id and e.firm_id = _firm_id
    for share;
  if not found then
    raise exception 'Choose a court appearance belonging to this matter.' using errcode = '23503';
  end if;

  for item in select value from jsonb_array_elements(version_row.items)
  loop
    item_key := template_row.template_key || '.' || (item->>'key');
    requirement_id := null;
    insert into public.matter_requirements (
      firm_id, matter_id, matter_event_id, template_id, title, description, origin,
      template_key, template_version, applicability_state, activation_state, progress_state
    ) values (
      _firm_id, _matter_id, _matter_event_id, _template_id, btrim(item->>'title'),
      nullif(btrim(item->>'description'),''), 'firm_template',
      item_key, _version, 'unassessed', 'not_triggered', 'not_started'
    )
    on conflict (firm_id, matter_id, matter_event_id, template_key)
      where matter_event_id is not null and template_key is not null
      do nothing
    returning id into requirement_id;

    if requirement_id is not null then
      inserted_count := inserted_count + 1;
      inserted_ids := inserted_ids || jsonb_build_array(requirement_id);
    else
      existing_count := existing_count + 1;
      select r.id, r.title, r.description, r.template_version, r.progress_state,
        r.applicability_state, r.activation_state, r.template_reviewed_version
        into existing_row
        from public.matter_requirements r
        where r.firm_id = _firm_id and r.matter_id = _matter_id
          and r.matter_event_id = _matter_event_id and r.template_key = item_key;
      if found and coalesce(existing_row.template_reviewed_version, existing_row.template_version) < _version
        and (existing_row.applicability_state = 'not_applicable'
          or existing_row.title is distinct from btrim(item->>'title')
          or existing_row.description is distinct from nullif(btrim(item->>'description'),'')) then
        changed_items := changed_items || jsonb_build_array(jsonb_build_object(
          'requirement_id', existing_row.id, 'template_key', item_key,
          'previous_version', coalesce(existing_row.template_reviewed_version, existing_row.template_version), 'new_version', _version,
          'previous_title', existing_row.title, 'proposed_title', btrim(item->>'title'),
          'previous_description', existing_row.description,
          'proposed_description', nullif(btrim(item->>'description'),''),
          'progress_state', existing_row.progress_state,
          'applicability_state', existing_row.applicability_state,
          'template_reviewed_version', existing_row.template_reviewed_version,
          'activation_state', existing_row.activation_state
        ));
      end if;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
      'requirement_id', r.id, 'template_key', r.template_key,
      'title', r.title, 'template_version', r.template_version,
      'template_reviewed_version', r.template_reviewed_version,
      'progress_state', r.progress_state
    ) order by r.template_key), '[]'::jsonb)
    into removed_items
    from public.matter_requirements r
    where r.firm_id = _firm_id and r.matter_id = _matter_id
      and r.matter_event_id = _matter_event_id
      and r.template_key like template_row.template_key || '.%'
      and not exists (
        select 1 from jsonb_array_elements(version_row.items) current_item
        where r.template_key = template_row.template_key || '.' || (current_item->>'key')
      );

  result_summary := jsonb_build_object(
    'template_name', template_row.name,
    'template_key', template_row.template_key,
    'template_version', _version,
    'inserted_count', inserted_count,
    'already_present_count', existing_count,
    'changed_existing', changed_items,
    'removed_existing', removed_items,
    'requirement_ids', inserted_ids
  );

  insert into public.firm_requirement_template_applications (
    firm_id, matter_id, matter_event_id, template_id, template_version, applied_by, result_summary
  ) values (
    _firm_id, _matter_id, _matter_event_id, _template_id, _version, auth.uid(), result_summary
  ) on conflict (firm_id, matter_id, matter_event_id, template_id, template_version) do nothing;

  return result_summary;
end;
$$;


create or replace function public.review_matter_requirement_template_item(
  _firm_id uuid, _matter_id uuid, _requirement_id uuid, _version integer, _decision text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  requirement_row public.matter_requirements%rowtype;
  template_row public.firm_requirement_templates%rowtype;
  version_row public.firm_requirement_template_versions%rowtype;
  item jsonb;
  item_key text;
  item_exists boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  perform 1 from public.firm_memberships fm
    where fm.firm_id = _firm_id and fm.user_id = auth.uid()
      and fm.role in ('owner','solicitor') and fm.status = 'active'
    for share;
  if not found then
    raise exception 'An active owner or solicitor membership is required.' using errcode = '42501';
  end if;
  perform 1 from public.matters m where m.id = _matter_id and m.firm_id = _firm_id for share;
  if not found or not public.can_access_matter(_matter_id) then
    raise exception 'Matter not found or access is restricted.' using errcode = '42501';
  end if;

  select * into requirement_row from public.matter_requirements r
    where r.id = _requirement_id and r.firm_id = _firm_id and r.matter_id = _matter_id
    for update;
  if not found or requirement_row.origin <> 'firm_template' or requirement_row.template_id is null then
    raise exception 'The template requirement could not be found.' using errcode = '23503';
  end if;
  if _version <= coalesce(requirement_row.template_reviewed_version, requirement_row.template_version) then
    raise exception 'This template version has already been reviewed for the requirement.' using errcode = '23514';
  end if;

  select * into template_row from public.firm_requirement_templates t
    where t.id = requirement_row.template_id and t.firm_id = _firm_id
    for share;
  if not found or template_row.current_version is distinct from _version then
    raise exception 'Review the current published template version.' using errcode = '23514';
  end if;
  select * into version_row from public.firm_requirement_template_versions v
    where v.template_id = template_row.id and v.firm_id = _firm_id
      and v.version = _version and v.status = 'published';
  if not found then
    raise exception 'The published template version could not be found.' using errcode = '23503';
  end if;

  item_key := substr(requirement_row.template_key, char_length(template_row.template_key) + 2);
  select value into item from jsonb_array_elements(version_row.items) current_item(value)
    where value->>'key' = item_key;
  item_exists := found;

  if item_exists and _decision not in ('kept_current','updated_to_template') then
    raise exception 'This item still exists in the template. Choose keep current or update to template.' using errcode = '22023';
  end if;
  if not item_exists and _decision not in ('retained_removed','marked_not_applicable') then
    raise exception 'This item was removed from the template. Choose retain or mark not applicable.' using errcode = '22023';
  end if;

  if _decision = 'updated_to_template' then
    update public.matter_requirements
      set title = btrim(item->>'title'),
          description = nullif(btrim(item->>'description'),''),
          template_reviewed_version = _version,
          template_review_decision = _decision
      where id = _requirement_id;
  elsif _decision = 'marked_not_applicable' then
    update public.matter_requirements
      set applicability_state = 'not_applicable',
          template_reviewed_version = _version,
          template_review_decision = _decision
      where id = _requirement_id;
  else
    update public.matter_requirements
      set template_reviewed_version = _version,
          template_review_decision = _decision
      where id = _requirement_id;
  end if;

  select * into requirement_row from public.matter_requirements r where r.id = _requirement_id;
  return jsonb_build_object(
    'requirement_id', requirement_row.id,
    'title', requirement_row.title,
    'applicability_state', requirement_row.applicability_state,
    'template_reviewed_version', requirement_row.template_reviewed_version,
    'template_review_decision', requirement_row.template_review_decision,
    'template_reviewed_at', requirement_row.template_reviewed_at,
    'template_reviewed_by', requirement_row.template_reviewed_by
  );
end;
$$;

revoke all on function public.review_matter_requirement_template_item(uuid,uuid,uuid,integer,text) from public, anon;
grant execute on function public.review_matter_requirement_template_item(uuid,uuid,uuid,integer,text) to authenticated;
comment on column public.matter_requirements.template_reviewed_version is
  'Latest published firm-template version explicitly considered by a lawyer for this requirement; the original template_version remains immutable.';
comment on column public.matter_requirements.template_review_decision is
  'Audited lawyer choice for a changed or removed template item: kept, updated, retained or marked not applicable.';
comment on function public.review_matter_requirement_template_item(uuid,uuid,uuid,integer,text) is
  'Records an explicit matter-scoped lawyer decision about a changed or removed item in the current published firm template version.';
