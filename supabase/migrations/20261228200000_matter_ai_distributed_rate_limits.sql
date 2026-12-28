-- Distributed, matter-scoped generation request limits.
-- Limits are intentionally provider-independent so switching providers cannot bypass them.

create table private.matter_ai_actor_rate_windows (
  firm_id uuid not null references public.firms(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 1 and 11),
  primary key (firm_id, actor_id)
);

create table private.matter_ai_firm_rate_windows (
  firm_id uuid primary key references public.firms(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 1 and 26)
);

alter table private.matter_ai_actor_rate_windows enable row level security;
alter table private.matter_ai_firm_rate_windows enable row level security;

revoke all on table private.matter_ai_actor_rate_windows from public, anon, authenticated, service_role;
revoke all on table private.matter_ai_firm_rate_windows from public, anon, authenticated, service_role;

create or replace function public.consume_matter_ai_generation_slot(
  _firm uuid,
  _matter uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _actor uuid := auth.uid();
  _now timestamptz := pg_catalog.clock_timestamp();
  _actor_count integer;
  _firm_count integer;
begin
  if _actor is null or _firm is null or _matter is null then
    raise exception 'Unavailable';
  end if;

  if public.is_firm_member(_firm) is not true
    or public.has_firm_role(_firm, array['owner', 'solicitor']::public.firm_role[]) is not true then
    raise exception 'Unavailable';
  end if;

  perform 1
  from public.matters
  where id = _matter
    and firm_id = _firm
  for share;

  if not found or public.can_access_matter(_matter) is not true then
    raise exception 'Unavailable';
  end if;

  insert into private.matter_ai_actor_rate_windows as existing (
    firm_id,
    actor_id,
    window_started_at,
    request_count
  )
  values (_firm, _actor, _now, 1)
  on conflict (firm_id, actor_id) do update
  set
    window_started_at = case
      when existing.window_started_at <= excluded.window_started_at - interval '60 seconds'
        then excluded.window_started_at
      else existing.window_started_at
    end,
    request_count = case
      when existing.window_started_at <= excluded.window_started_at - interval '60 seconds'
        then 1
      else least(existing.request_count + 1, 11)
    end
  returning request_count into _actor_count;

  -- Do not let one actor exhaust the shared firm window after hitting their own cap.
  if _actor_count > 10 then
    return false;
  end if;

  insert into private.matter_ai_firm_rate_windows as existing (
    firm_id,
    window_started_at,
    request_count
  )
  values (_firm, _now, 1)
  on conflict (firm_id) do update
  set
    window_started_at = case
      when existing.window_started_at <= excluded.window_started_at - interval '60 seconds'
        then excluded.window_started_at
      else existing.window_started_at
    end,
    request_count = case
      when existing.window_started_at <= excluded.window_started_at - interval '60 seconds'
        then 1
      else least(existing.request_count + 1, 26)
    end
  returning request_count into _firm_count;

  return _firm_count <= 25;
end;
$$;

revoke all on function public.consume_matter_ai_generation_slot(uuid, uuid) from public, anon, service_role;
grant execute on function public.consume_matter_ai_generation_slot(uuid, uuid) to authenticated;

comment on table private.matter_ai_actor_rate_windows is
  'Private atomic 60-second matter AI generation windows, capped at 10 requests per actor per firm.';
comment on table private.matter_ai_firm_rate_windows is
  'Private atomic 60-second matter AI generation windows, capped at 25 requests per firm.';
comment on function public.consume_matter_ai_generation_slot(uuid, uuid) is
  'Checks active firm membership, solicitor/owner role and matter access, then consumes provider-independent actor and firm generation limits.';
