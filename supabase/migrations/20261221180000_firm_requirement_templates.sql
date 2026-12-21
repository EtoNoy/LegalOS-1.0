-- Firm-owned, versioned workflow templates for appearance-specific preparation.
-- Published versions are immutable. Applying a version is transactional and additive:
-- existing lawyer-reviewed requirements are never overwritten or deleted.

create table public.firm_requirement_templates (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  template_key text not null,
  name text not null,
  description text,
  jurisdiction text not null default 'Australia',
  court text,
  matter_type text,
  appearance_type text not null,
  procedural_stage text,
  status text not null default 'active' check (status in ('active','archived')),
  current_version integer,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint firm_requirement_templates_id_firm_unique unique (id, firm_id),
  constraint firm_requirement_templates_key_unique unique (firm_id, template_key),
  constraint firm_requirement_templates_key_format check (
    char_length(template_key) between 1 and 50
    and template_key ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'
  ),
  constraint firm_requirement_templates_name_length check (char_length(btrim(name)) between 1 and 160),
  constraint firm_requirement_templates_description_length check (description is null or char_length(description) <= 2000),
  constraint firm_requirement_templates_jurisdiction_length check (char_length(btrim(jurisdiction)) between 1 and 100),
  constraint firm_requirement_templates_court_length check (court is null or char_length(court) <= 160),
  constraint firm_requirement_templates_matter_type_length check (matter_type is null or char_length(matter_type) <= 100),
  constraint firm_requirement_templates_appearance_type_length check (char_length(btrim(appearance_type)) between 1 and 100),
  constraint firm_requirement_templates_stage_length check (procedural_stage is null or char_length(procedural_stage) <= 100),
  constraint firm_requirement_templates_current_version_positive check (current_version is null or current_version > 0)
);

create table public.firm_requirement_template_versions (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  template_id uuid not null,
  version integer not null check (version > 0),
  items jsonb not null,
  status text not null default 'draft' check (status in ('draft','published')),
  created_by uuid references auth.users(id) on delete set null,
  published_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  constraint firm_requirement_template_versions_template_fk
    foreign key (template_id, firm_id)
    references public.firm_requirement_templates(id, firm_id) on delete cascade,
  constraint firm_requirement_template_versions_template_version_unique
    unique (template_id, firm_id, version),
  constraint firm_requirement_template_versions_id_template_unique
    unique (id, template_id, firm_id),
  constraint firm_requirement_template_versions_publication_pair
    check ((status = 'draft' and published_at is null and published_by is null)
      or (status = 'published' and published_at is not null and published_by is not null)),
  constraint firm_requirement_template_versions_items_array
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50)
);

create unique index firm_requirement_template_one_draft_idx
  on public.firm_requirement_template_versions (template_id)
  where status = 'draft';

alter table public.firm_requirement_templates
  add constraint firm_requirement_templates_current_version_fk
  foreign key (id, firm_id, current_version)
  references public.firm_requirement_template_versions(template_id, firm_id, version)
  deferrable initially deferred;

create table public.firm_requirement_template_applications (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  matter_id uuid not null,
  matter_event_id uuid not null,
  template_id uuid not null,
  template_version integer not null,
  applied_by uuid references auth.users(id) on delete set null,
  applied_at timestamptz not null default now(),
  result_summary jsonb not null default '{}'::jsonb
    check (jsonb_typeof(result_summary) = 'object'),
  constraint firm_requirement_template_applications_matter_fk
    foreign key (matter_id, firm_id) references public.matters(id, firm_id) on delete cascade,
  constraint firm_requirement_template_applications_event_fk
    foreign key (matter_event_id, matter_id, firm_id)
    references public.matter_events(id, matter_id, firm_id) on delete cascade,
  constraint firm_requirement_template_applications_version_fk
    foreign key (template_id, firm_id, template_version)
    references public.firm_requirement_template_versions(template_id, firm_id, version),
  constraint firm_requirement_template_applications_unique
    unique (firm_id, matter_id, matter_event_id, template_id, template_version)
);

create index firm_requirement_templates_firm_status_idx
  on public.firm_requirement_templates (firm_id, status, name);
create index firm_requirement_template_versions_lookup_idx
  on public.firm_requirement_template_versions (firm_id, template_id, version desc);
create index firm_requirement_template_applications_matter_idx
  on public.firm_requirement_template_applications (firm_id, matter_id, matter_event_id, applied_at desc);

alter table public.firm_requirement_templates enable row level security;
alter table public.firm_requirement_template_versions enable row level security;
alter table public.firm_requirement_template_applications enable row level security;

revoke all on public.firm_requirement_templates, public.firm_requirement_template_versions,
  public.firm_requirement_template_applications from public, anon, authenticated;
grant select on public.firm_requirement_templates, public.firm_requirement_template_versions,
  public.firm_requirement_template_applications to authenticated;

create policy "Members read active requirement templates"
  on public.firm_requirement_templates for select to authenticated
  using (
    public.is_firm_member(firm_id)
    and (status = 'active' or public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  );
create policy "Members read published requirement template versions"
  on public.firm_requirement_template_versions for select to authenticated
  using (
    public.is_firm_member(firm_id)
    and (status = 'published' or public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  );
create policy "Members read accessible requirement template applications"
  on public.firm_requirement_template_applications for select to authenticated
  using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

create or replace function private.validate_firm_requirement_template()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'An authenticated firm owner is required.' using errcode = '42501';
  end if;
  perform 1 from public.firm_memberships fm
    where fm.firm_id = new.firm_id and fm.user_id = auth.uid()
      and fm.role = 'owner' and fm.status = 'active'
    for share;
  if not found then
    raise exception 'Only active firm owners can manage requirement templates.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.firm_id is distinct from old.firm_id
      or new.template_key is distinct from old.template_key
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Template identity and creation details are immutable.' using errcode = '23514';
    end if;
    if current_user = 'authenticated' and new.current_version is distinct from old.current_version then
      raise exception 'Only the publish workflow can change the current template version.' using errcode = '42501';
    end if;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.validate_firm_requirement_template() from public, anon, authenticated;

create trigger firm_requirement_templates_validate
  before insert or update on public.firm_requirement_templates
  for each row execute function private.validate_firm_requirement_template();
create trigger firm_requirement_templates_audit
  after insert or update on public.firm_requirement_templates
  for each row execute function public.write_audit_event();

create or replace function private.validate_firm_requirement_template_version()
returns trigger language plpgsql set search_path = '' as $$
declare
  template_firm uuid;
  latest_version integer;
  item jsonb;
  item_key text;
  seen_keys text[] := array[]::text[];
begin
  if auth.uid() is null then
    raise exception 'An authenticated firm owner is required.' using errcode = '42501';
  end if;

  perform 1 from public.firm_memberships fm
    where fm.firm_id = new.firm_id and fm.user_id = auth.uid()
      and fm.role = 'owner' and fm.status = 'active'
    for share;
  if not found then
    raise exception 'Only active firm owners can manage requirement templates.' using errcode = '42501';
  end if;

  perform 1 from public.firm_requirement_templates t
    where t.id = new.template_id and t.firm_id = new.firm_id and t.status = 'active'
    for update;
  if not found then
    raise exception 'The active firm template could not be found.' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    select coalesce(max(v.version), 0) into latest_version
      from public.firm_requirement_template_versions v
      where v.template_id = new.template_id and v.firm_id = new.firm_id;
    if new.version <> latest_version + 1 then
      raise exception 'Template versions must be created sequentially.' using errcode = '23514';
    end if;
    if new.status <> 'draft' or new.published_at is not null or new.published_by is not null then
      raise exception 'New template versions must begin as drafts.' using errcode = '23514';
    end if;
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if old.status = 'published' then
      raise exception 'Published template versions are immutable. Create a new version.' using errcode = '23514';
    end if;
    if new.firm_id is distinct from old.firm_id
      or new.template_id is distinct from old.template_id
      or new.version is distinct from old.version
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Template version identity is immutable.' using errcode = '23514';
    end if;
    if current_user = 'authenticated' and (
      new.status is distinct from old.status
      or new.published_at is distinct from old.published_at
      or new.published_by is distinct from old.published_by
    ) then
      raise exception 'Only the publish workflow can publish a template version.' using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;

  if jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) < 1 or jsonb_array_length(new.items) > 50 then
    raise exception 'A template version must contain between 1 and 50 items.' using errcode = '23514';
  end if;

  for item in select value from jsonb_array_elements(new.items)
  loop
    if jsonb_typeof(item) <> 'object'
      or exists (select 1 from jsonb_object_keys(item) as keys(key) where key not in ('key','title','description','category')) then
      raise exception 'Template items contain unsupported fields.' using errcode = '23514';
    end if;
    if jsonb_typeof(item->'key') <> 'string' or jsonb_typeof(item->'title') <> 'string' then
      raise exception 'Each template item requires a key and title.' using errcode = '23514';
    end if;
    item_key := item->>'key';
    if char_length(item_key) not between 1 and 60 or item_key !~ '^[a-z0-9]+([.-][a-z0-9]+)*$' then
      raise exception 'Template item keys must be short lowercase stable identifiers.' using errcode = '23514';
    end if;
    if item_key = any(seen_keys) then
      raise exception 'Template item keys must be unique within a version.' using errcode = '23514';
    end if;
    seen_keys := array_append(seen_keys, item_key);
    if char_length(btrim(item->>'title')) not between 1 and 200 then
      raise exception 'Template item titles must contain 1 to 200 characters.' using errcode = '23514';
    end if;
    if item ? 'description' and jsonb_typeof(item->'description') not in ('string','null') then
      raise exception 'Template item descriptions must be text.' using errcode = '23514';
    end if;
    if char_length(coalesce(item->>'description','')) > 2000 then
      raise exception 'Template item descriptions cannot exceed 2,000 characters.' using errcode = '23514';
    end if;
    if item ? 'category' and jsonb_typeof(item->'category') not in ('string','null') then
      raise exception 'Template item categories must be text.' using errcode = '23514';
    end if;
    if char_length(coalesce(item->>'category','')) > 80 then
      raise exception 'Template item categories cannot exceed 80 characters.' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.validate_firm_requirement_template_version() from public, anon, authenticated;

create trigger firm_requirement_template_versions_validate
  before insert or update on public.firm_requirement_template_versions
  for each row execute function private.validate_firm_requirement_template_version();
create trigger firm_requirement_template_versions_audit
  after insert or update on public.firm_requirement_template_versions
  for each row execute function public.write_audit_event();

create trigger firm_requirement_template_applications_audit
  after insert on public.firm_requirement_template_applications
  for each row execute function public.write_audit_event();

create or replace function public.create_firm_requirement_template(
  _firm_id uuid, _template_key text, _name text, _description text,
  _jurisdiction text, _court text, _matter_type text, _appearance_type text,
  _procedural_stage text, _items jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  template_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  perform 1 from public.firm_memberships fm
    where fm.firm_id = _firm_id and fm.user_id = auth.uid()
      and fm.role = 'owner' and fm.status = 'active'
    for share;
  if not found then
    raise exception 'Only active firm owners can manage requirement templates.' using errcode = '42501';
  end if;

  insert into public.firm_requirement_templates (
    firm_id, template_key, name, description, jurisdiction, court,
    matter_type, appearance_type, procedural_stage
  ) values (
    _firm_id, lower(btrim(_template_key)), btrim(_name), nullif(btrim(_description),''),
    coalesce(nullif(btrim(_jurisdiction),''),'Australia'), nullif(btrim(_court),''),
    nullif(btrim(_matter_type),''), btrim(_appearance_type), nullif(btrim(_procedural_stage),'')
  ) returning id into template_id;

  insert into public.firm_requirement_template_versions (firm_id, template_id, version, items)
  values (_firm_id, template_id, 1, _items);
  return template_id;
end;
$$;

create or replace function public.create_firm_requirement_template_version(
  _firm_id uuid, _template_id uuid, _items jsonb
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  next_version integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  perform 1 from public.firm_memberships fm
    where fm.firm_id = _firm_id and fm.user_id = auth.uid()
      and fm.role = 'owner' and fm.status = 'active'
    for share;
  if not found then
    raise exception 'Only active firm owners can manage requirement templates.' using errcode = '42501';
  end if;

  perform 1 from public.firm_requirement_templates t
    where t.id = _template_id and t.firm_id = _firm_id and t.status = 'active'
    for update;
  if not found then
    raise exception 'The active firm template could not be found.' using errcode = '23503';
  end if;
  select coalesce(max(v.version),0)+1 into next_version
    from public.firm_requirement_template_versions v
    where v.template_id = _template_id and v.firm_id = _firm_id;
  insert into public.firm_requirement_template_versions (firm_id, template_id, version, items)
  values (_firm_id, _template_id, next_version, _items);
  return next_version;
end;
$$;

create or replace function public.publish_firm_requirement_template_version(
  _firm_id uuid, _template_id uuid, _version integer
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  current_version integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  perform 1 from public.firm_memberships fm
    where fm.firm_id = _firm_id and fm.user_id = auth.uid()
      and fm.role = 'owner' and fm.status = 'active'
    for share;
  if not found then
    raise exception 'Only active firm owners can publish requirement templates.' using errcode = '42501';
  end if;
  perform 1 from public.firm_requirement_templates t
    where t.id = _template_id and t.firm_id = _firm_id and t.status = 'active'
    for update;
  if not found then
    raise exception 'The active firm template could not be found.' using errcode = '23503';
  end if;
  select t.current_version into current_version
    from public.firm_requirement_templates t
    where t.id = _template_id and t.firm_id = _firm_id;
  if exists (
    select 1 from public.firm_requirement_template_versions v
    where v.template_id = _template_id and v.firm_id = _firm_id and v.status = 'published'
      and v.version > _version
  ) then
    raise exception 'A newer template version has already been published.' using errcode = '23514';
  end if;
  update public.firm_requirement_template_versions
    set status = 'published', published_by = auth.uid(), published_at = now()
    where template_id = _template_id and firm_id = _firm_id
      and version = _version and status = 'draft';
  if not found then
    raise exception 'The requested template draft was not found.' using errcode = '23503';
  end if;
  update public.firm_requirement_templates
    set current_version = _version
    where id = _template_id and firm_id = _firm_id;
  return _version;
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
      firm_id, matter_id, matter_event_id, title, description, origin,
      template_key, template_version, applicability_state, activation_state, progress_state
    ) values (
      _firm_id, _matter_id, _matter_event_id, btrim(item->>'title'),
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
        r.applicability_state, r.activation_state
        into existing_row
        from public.matter_requirements r
        where r.firm_id = _firm_id and r.matter_id = _matter_id
          and r.matter_event_id = _matter_event_id and r.template_key = item_key;
      if found and existing_row.template_version < _version
        and (existing_row.title is distinct from btrim(item->>'title')
          or existing_row.description is distinct from nullif(btrim(item->>'description'),'')) then
        changed_items := changed_items || jsonb_build_array(jsonb_build_object(
          'requirement_id', existing_row.id, 'template_key', item_key,
          'previous_version', existing_row.template_version, 'new_version', _version,
          'previous_title', existing_row.title, 'proposed_title', btrim(item->>'title'),
          'previous_description', existing_row.description,
          'proposed_description', nullif(btrim(item->>'description'),''),
          'progress_state', existing_row.progress_state,
          'applicability_state', existing_row.applicability_state,
          'activation_state', existing_row.activation_state
        ));
      end if;
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
      'requirement_id', r.id, 'template_key', r.template_key,
      'title', r.title, 'template_version', r.template_version,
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

revoke all on function public.create_firm_requirement_template(uuid,text,text,text,text,text,text,text,text,jsonb) from public, anon;
revoke all on function public.create_firm_requirement_template_version(uuid,uuid,jsonb) from public, anon;
revoke all on function public.publish_firm_requirement_template_version(uuid,uuid,integer) from public, anon;
revoke all on function public.apply_firm_requirement_template_version(uuid,uuid,uuid,uuid,integer) from public, anon;
grant execute on function public.create_firm_requirement_template(uuid,text,text,text,text,text,text,text,text,jsonb) to authenticated;
grant execute on function public.create_firm_requirement_template_version(uuid,uuid,jsonb) to authenticated;
grant execute on function public.publish_firm_requirement_template_version(uuid,uuid,integer) to authenticated;
grant execute on function public.apply_firm_requirement_template_version(uuid,uuid,uuid,uuid,integer) to authenticated;

comment on table public.firm_requirement_templates is
  'Firm-owned appearance/workflow template identity and current published version. Templates are not universal legal checklists.';
comment on table public.firm_requirement_template_versions is
  'Versioned firm workflow definitions. Published item arrays are immutable; new changes require a new draft version.';
comment on table public.firm_requirement_template_applications is
  'Idempotent record of a firm template version applied to a matter court event, with a non-destructive reconciliation summary.';
comment on function public.apply_firm_requirement_template_version(uuid,uuid,uuid,uuid,integer) is
  'Applies only new template items to a matter appearance. Existing requirements are never overwritten or dismissed; changed and removed items are returned for lawyer review.';
