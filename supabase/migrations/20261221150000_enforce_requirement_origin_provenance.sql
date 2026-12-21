-- Keep requirement origin and high-authority timing provenance trustworthy.
-- Authenticated application users create lawyer-origin requirements only.
-- Trusted server-side generators may create court/procedural/template/AI-derived rows.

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
    if new.origin is distinct from old.origin
      or new.template_key is distinct from old.template_key
      or new.template_version is distinct from old.template_version then
      raise exception 'Requirement origin and template identity are immutable.' using errcode = '23514';
    end if;
  end if;

  if current_user = 'authenticated' then
    if new.origin <> 'lawyer' or new.template_key is not null or new.template_version is not null then
      raise exception 'Only trusted generators may assign non-lawyer origin or template identity.' using errcode = '42501';
    end if;
    if exists (
      select 1 from jsonb_each_text(new.timing_sources) timing_source
      where timing_source.value not in ('lawyer_set','expected_response')
    ) then
      raise exception 'Authenticated users may only record lawyer-set or expected-response timing provenance.' using errcode = '42501';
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

comment on column public.matter_requirements.origin is
  'Trusted provenance category. Authenticated users may create lawyer-origin rows only; other origins are reserved for trusted generators.';
comment on column public.matter_requirements.timing_sources is
  'Per-field provenance. Authenticated users may record lawyer_set or expected_response; higher-authority sources are assigned by trusted generators.';
