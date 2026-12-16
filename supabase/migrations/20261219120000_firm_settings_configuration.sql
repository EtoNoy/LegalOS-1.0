-- Firm-scoped configuration for LegalOS administration.
-- Writes are exposed only through owner-checked SECURITY DEFINER functions.
create table if not exists public.firm_settings (
  firm_id uuid primary key references public.firms(id) on delete cascade,
  branding jsonb not null default '{}'::jsonb,
  practice jsonb not null default '{}'::jsonb,
  workflows jsonb not null default '{}'::jsonb,
  billing jsonb not null default '{}'::jsonb,
  client_experience jsonb not null default '{}'::jsonb,
  security jsonb not null default '{}'::jsonb,
  documents jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint firm_settings_sections_are_objects check (
    jsonb_typeof(branding) = 'object'
    and jsonb_typeof(practice) = 'object'
    and jsonb_typeof(workflows) = 'object'
    and jsonb_typeof(billing) = 'object'
    and jsonb_typeof(client_experience) = 'object'
    and jsonb_typeof(security) = 'object'
    and jsonb_typeof(documents) = 'object'
  )
);

create table if not exists public.firm_settings_history (
  id bigint generated always as identity primary key,
  firm_id uuid not null references public.firms(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  section text not null check (section in ('branding','practice','workflows','billing','client_experience','security','documents')),
  previous_value jsonb not null default '{}'::jsonb,
  new_value jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists firm_settings_history_firm_created_idx
  on public.firm_settings_history (firm_id, created_at desc, id desc);

alter table public.firm_settings enable row level security;
alter table public.firm_settings_history enable row level security;
revoke all on public.firm_settings from anon, authenticated;
revoke all on public.firm_settings_history from anon, authenticated;

create or replace function public.get_firm_settings(_firm uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.has_firm_role(_firm, array['owner']::text[]) then
    raise exception 'Only active firm owners can view firm settings.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'branding', coalesce(s.branding, '{}'::jsonb),
    'practice', coalesce(s.practice, '{}'::jsonb),
    'workflows', coalesce(s.workflows, '{}'::jsonb),
    'billing', coalesce(s.billing, '{}'::jsonb),
    'client_experience', coalesce(s.client_experience, '{}'::jsonb),
    'security', coalesce(s.security, '{}'::jsonb),
    'documents', coalesce(s.documents, '{}'::jsonb),
    'updated_at', s.updated_at
  )
  into result
  from (select _firm as firm_id) requested
  left join public.firm_settings s on s.firm_id = requested.firm_id;
  return coalesce(result, '{}'::jsonb);
end;
$$;

create or replace function public.save_firm_settings(_firm uuid, _section text, _value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  previous jsonb := '{}'::jsonb;
  updated timestamptz;
begin
  if not public.has_firm_role(_firm, array['owner']::text[]) then
    raise exception 'Only active firm owners can change firm settings.' using errcode = '42501';
  end if;
  if _section not in ('branding','practice','workflows','billing','client_experience','security','documents') then
    raise exception 'Unsupported firm settings section.';
  end if;
  if jsonb_typeof(_value) <> 'object' or pg_column_size(_value) > 65536 then
    raise exception 'Settings must be a JSON object no larger than 64 KB.';
  end if;

  select case _section
    when 'branding' then branding
    when 'practice' then practice
    when 'workflows' then workflows
    when 'billing' then billing
    when 'client_experience' then client_experience
    when 'security' then security
    when 'documents' then documents
  end
  into previous
  from public.firm_settings
  where firm_id = _firm;

  insert into public.firm_settings (
    firm_id, branding, practice, workflows, billing, client_experience, security, documents, updated_by, updated_at
  )
  values (
    _firm,
    case when _section = 'branding' then _value else '{}'::jsonb end,
    case when _section = 'practice' then _value else '{}'::jsonb end,
    case when _section = 'workflows' then _value else '{}'::jsonb end,
    case when _section = 'billing' then _value else '{}'::jsonb end,
    case when _section = 'client_experience' then _value else '{}'::jsonb end,
    case when _section = 'security' then _value else '{}'::jsonb end,
    case when _section = 'documents' then _value else '{}'::jsonb end,
    auth.uid(),
    now()
  )
  on conflict (firm_id) do update set
    branding = case when _section = 'branding' then _value else firm_settings.branding end,
    practice = case when _section = 'practice' then _value else firm_settings.practice end,
    workflows = case when _section = 'workflows' then _value else firm_settings.workflows end,
    billing = case when _section = 'billing' then _value else firm_settings.billing end,
    client_experience = case when _section = 'client_experience' then _value else firm_settings.client_experience end,
    security = case when _section = 'security' then _value else firm_settings.security end,
    documents = case when _section = 'documents' then _value else firm_settings.documents end,
    updated_by = auth.uid(),
    updated_at = now()
  returning updated_at into updated;

  insert into public.firm_settings_history (firm_id, actor_id, section, previous_value, new_value)
  values (_firm, auth.uid(), _section, coalesce(previous, '{}'::jsonb), _value);

  return jsonb_build_object('section', _section, 'value', _value, 'updated_at', updated);
end;
$$;

create or replace function public.get_firm_settings_history(_firm uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.has_firm_role(_firm, array['owner']::text[]) then
    raise exception 'Only active firm owners can view firm settings history.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'section', section,
    'actor_id', actor_id,
    'previous_value', previous_value,
    'new_value', new_value,
    'created_at', created_at
  ) order by created_at desc, id desc), '[]'::jsonb)
  into result
  from (
    select id, section, actor_id, previous_value, new_value, created_at
    from public.firm_settings_history
    where firm_id = _firm
    order by created_at desc, id desc
    limit 100
  ) recent;
  return result;
end;
$$;

revoke all on function public.get_firm_settings(uuid) from public, anon;
revoke all on function public.save_firm_settings(uuid, text, jsonb) from public, anon;
revoke all on function public.get_firm_settings_history(uuid) from public, anon;
grant execute on function public.get_firm_settings(uuid) to authenticated;
grant execute on function public.save_firm_settings(uuid, text, jsonb) to authenticated;
grant execute on function public.get_firm_settings_history(uuid) to authenticated;
