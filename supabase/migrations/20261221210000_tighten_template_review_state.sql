-- Tighten review metadata constraints and stop resurfacing decisions already reviewed.
alter table public.matter_requirements
  drop constraint matter_requirements_template_review_version_check,
  drop constraint matter_requirements_template_reviewed_by_fkey,
  add constraint matter_requirements_template_review_version_check
    check (
      (template_reviewed_version is null and template_review_decision is null
        and template_reviewed_at is null and template_reviewed_by is null)
      or (template_reviewed_version is not null and template_version is not null
        and template_reviewed_version >= template_version
        and template_review_decision is not null
        and template_review_decision in ('kept_current','updated_to_template','retained_removed','marked_not_applicable')
        and template_reviewed_at is not null and template_reviewed_by is not null)
    );

comment on column public.matter_requirements.template_reviewed_by is
  'Actor UUID retained as historical provenance even if the corresponding Auth account is later removed.';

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
      and coalesce(r.template_reviewed_version, r.template_version) < _version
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
  if _decision is null or _decision not in ('kept_current','updated_to_template','retained_removed','marked_not_applicable') then
    raise exception 'Choose a valid template review decision.' using errcode = '22023';
  end if;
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
  if not found or template_row.status <> 'active' or template_row.current_version is distinct from _version then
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
