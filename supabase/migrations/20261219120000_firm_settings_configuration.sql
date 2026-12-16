-- Firm-scoped configuration for LegalOS administration.
-- Settings are owner-readable/writable through RLS-protected invoker RPCs.
-- Configuration history is recorded by a private database trigger.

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
  actor_name text not null default 'Former member or unavailable account',
  section text not null check (section in ('branding','practice','workflows','billing','client_experience','security','documents')),
  previous_value jsonb not null default '{}'::jsonb,
  new_value jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists firm_settings_history_firm_created_idx
  on public.firm_settings_history (firm_id, created_at desc, id desc);

alter table public.firm_settings enable row level security;
alter table public.firm_settings_history enable row level security;

revoke all on public.firm_settings from public, anon, authenticated;
revoke all on public.firm_settings_history from public, anon, authenticated;
grant select on public.firm_settings to authenticated;
grant insert (firm_id, branding, practice, workflows, billing, client_experience, security, documents) on public.firm_settings to authenticated;
grant update (branding, practice, workflows, billing, client_experience, security, documents) on public.firm_settings to authenticated;
grant select on public.firm_settings_history to authenticated;

create policy firm_settings_owner_select
  on public.firm_settings for select to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

create policy firm_settings_owner_insert
  on public.firm_settings for insert to authenticated
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

create policy firm_settings_owner_update
  on public.firm_settings for update to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

create policy firm_settings_history_owner_select
  on public.firm_settings_history for select to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.stamp_firm_settings_actor()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $
begin
  if auth.uid() is null then
    raise exception 'An authenticated actor is required to change firm settings.' using errcode = '42501';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$;

revoke all on function private.stamp_firm_settings_actor() from public, anon, authenticated;

drop trigger if exists firm_settings_stamp_actor on public.firm_settings;
create trigger firm_settings_stamp_actor
  before insert or update on public.firm_settings
  for each row execute function private.stamp_firm_settings_actor();

create or replace function private.capture_firm_settings_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_label text;
begin
  if auth.uid() is null then
    raise exception 'An authenticated actor is required to change firm settings.' using errcode = '42501';
  end if;

  select coalesce(p.full_name, 'Former member or unavailable account')
    into actor_label
    from public.profiles p
    where p.id = auth.uid();
  actor_label := coalesce(actor_label, 'Former member or unavailable account');

  if tg_op = 'INSERT' or new.branding is distinct from old.branding then
    if tg_op = 'UPDATE' or new.branding <> '{}'::jsonb then
      insert into public.firm_settings_history (firm_id, actor_id, actor_name, section, previous_value, new_value)
      values (new.firm_id, auth.uid(), actor_label, 'branding', case when tg_op = 'INSERT' then '{}'::jsonb else old.branding end, new.branding);
    end if;
  end if;
  if tg_op = 'INSERT' or new.practice is distinct from old.practice then
    if tg_op = 'UPDATE' or new.practice <> '{}'::jsonb then
      insert into public.firm_settings_history (firm_id, actor_id, actor_name, section, previous_value, new_value)
      values (new.firm_id, auth.uid(), actor_label, 'practice', case when tg_op = 'INSERT' then '{}'::jsonb else old.practice end, new.practice);
    end if;
  end if;
  if tg_op = 'INSERT' or new.workflows is distinct from old.workflows then
    if tg_op = 'UPDATE' or new.workflows <> '{}'::jsonb then
      insert into public.firm_settings_history (firm_id, actor_id, actor_name, section, previous_value, new_value)
      values (new.firm_id, auth.uid(), actor_label, 'workflows', case when tg_op = 'INSERT' then '{}'::jsonb else old.workflows end, new.workflows);
    end if;
  end if;
  if tg_op = 'INSERT' or new.billing is distinct from old.billing then
    if tg_op = 'UPDATE' or new.billing <> '{}'::jsonb then
      insert into public.firm_settings_history (firm_id, actor_id, actor_name, section, previous_value, new_value)
      values (new.firm_id, auth.uid(), actor_label, 'billing', case when tg_op = 'INSERT' then '{}'::jsonb else old.billing end, new.billing);
    end if;
  end if;
  if tg_op = 'INSERT' or new.client_experience is distinct from old.client_experience then
    if tg_op = 'UPDATE' or new.client_experience <> '{}'::jsonb then
      insert into public.firm_settings_history (firm_id, actor_id, actor_name, section, previous_value, new_value)
      values (new.firm_id, auth.uid(), actor_label, 'client_experience', case when tg_op = 'INSERT' then '{}'::jsonb else old.client_experience end, new.client_experience);
    end if;
  end if;
  if tg_op = 'INSERT' or new.security is distinct from old.security then
    if tg_op = 'UPDATE' or new.security <> '{}'::jsonb then
      insert into public.firm_settings_history (firm_id, actor_id, actor_name, section, previous_value, new_value)
      values (new.firm_id, auth.uid(), actor_label, 'security', case when tg_op = 'INSERT' then '{}'::jsonb else old.security end, new.security);
    end if;
  end if;
  if tg_op = 'INSERT' or new.documents is distinct from old.documents then
    if tg_op = 'UPDATE' or new.documents <> '{}'::jsonb then
      insert into public.firm_settings_history (firm_id, actor_id, actor_name, section, previous_value, new_value)
      values (new.firm_id, auth.uid(), actor_label, 'documents', case when tg_op = 'INSERT' then '{}'::jsonb else old.documents end, new.documents);
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.capture_firm_settings_history() from public, anon, authenticated;

drop trigger if exists firm_settings_capture_history on public.firm_settings;
create trigger firm_settings_capture_history
  after insert or update on public.firm_settings
  for each row execute function private.capture_firm_settings_history();

create or replace function public.get_firm_settings(_firm uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to view firm settings.' using errcode = '42501';
  end if;
  if not public.has_firm_role(_firm, array['owner']::public.firm_role[]) then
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
security invoker
set search_path = ''
as $$
declare
  updated timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to change firm settings.' using errcode = '42501';
  end if;
  if not public.has_firm_role(_firm, array['owner']::public.firm_role[]) then
    raise exception 'Only active firm owners can change firm settings.' using errcode = '42501';
  end if;
  if _section not in ('branding','practice','workflows','billing','client_experience','security','documents') then
    raise exception 'Unsupported firm settings section.';
  end if;
  if _value is null or jsonb_typeof(_value) is distinct from 'object' or pg_column_size(_value) > 65536 then
    raise exception 'Settings must be a JSON object no larger than 64 KB.';
  end if;

  insert into public.firm_settings as current_settings (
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
    case when _section = 'documents' then _value else '{}'::jsonb end
  )
  on conflict (firm_id) do update set
    branding = case when _section = 'branding' then _value else current_settings.branding end,
    practice = case when _section = 'practice' then _value else current_settings.practice end,
    workflows = case when _section = 'workflows' then _value else current_settings.workflows end,
    billing = case when _section = 'billing' then _value else current_settings.billing end,
    client_experience = case when _section = 'client_experience' then _value else current_settings.client_experience end,
    security = case when _section = 'security' then _value else current_settings.security end,
    documents = case when _section = 'documents' then _value else current_settings.documents end
  returning updated_at into updated;

  return jsonb_build_object('section', _section, 'value', _value, 'updated_at', updated);
end;
$$;

create or replace function public.get_firm_settings_history(_firm uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to view firm settings history.' using errcode = '42501';
  end if;
  if not public.has_firm_role(_firm, array['owner']::public.firm_role[]) then
    raise exception 'Only active firm owners can view firm settings history.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'section', section,
    'actor_id', actor_id,
    'actor_name', actor_name,
    'previous_value', previous_value,
    'new_value', new_value,
    'created_at', created_at
  ) order by created_at desc, id desc), '[]'::jsonb)
  into result
  from (
    select id, section, actor_id, actor_name, previous_value, new_value, created_at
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
