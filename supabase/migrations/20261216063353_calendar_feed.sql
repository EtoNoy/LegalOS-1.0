-- Private calendar feed so court dates reach a phone's own calendar app (with alerts)
-- without an email or SMS provider. The link contains a random secret; only its SHA-256 hash is stored.
-- The feed is read through a SECURITY DEFINER function, so no service-role key is needed.

create table if not exists public.calendar_feed_tokens (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists calendar_feed_tokens_user_idx on public.calendar_feed_tokens (firm_id, user_id) where revoked_at is null;

alter table public.calendar_feed_tokens enable row level security;
revoke all on public.calendar_feed_tokens from anon, authenticated;
grant select on public.calendar_feed_tokens to authenticated;
grant all on public.calendar_feed_tokens to service_role;

drop policy if exists "Users see their own feed links" on public.calendar_feed_tokens;
create policy "Users see their own feed links" on public.calendar_feed_tokens for select to authenticated
  using (user_id = auth.uid() and public.is_firm_member(firm_id));

create or replace function public.create_calendar_feed_token(_firm uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  _token text;
begin
  if auth.uid() is null or not public.is_firm_member(_firm) then
    raise exception 'Your firm membership is not active.';
  end if;
  update public.calendar_feed_tokens set revoked_at = now()
   where firm_id = _firm and user_id = auth.uid() and revoked_at is null;
  _token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.calendar_feed_tokens (firm_id, user_id, token_hash)
  values (_firm, auth.uid(), encode(sha256(convert_to(_token, 'UTF8')), 'hex'));
  return _token;
end;
$$;

create or replace function public.revoke_calendar_feed_token(_firm uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_firm_member(_firm) then
    raise exception 'Your firm membership is not active.';
  end if;
  update public.calendar_feed_tokens set revoked_at = now()
   where firm_id = _firm and user_id = auth.uid() and revoked_at is null;
end;
$$;

-- Court dates for the token's owner, honouring suspended memberships and ethical walls.
-- Notes, charges and outcomes are deliberately not included.
create or replace function public.calendar_feed_events(_token text)
returns table (
  id uuid, kind text, title text, starts_at timestamptz, ends_at timestamptz,
  court text, location text, updated_at timestamptz,
  matter_title text, matter_reference text, client_name text
)
language sql
stable
security definer
set search_path = public
as $$
  with t as (
    select ft.firm_id, ft.user_id
    from public.calendar_feed_tokens ft
    where ft.token_hash = encode(sha256(convert_to(_token, 'UTF8')), 'hex')
      and ft.revoked_at is null
      and exists (
        select 1 from public.firm_memberships fm
        where fm.firm_id = ft.firm_id and fm.user_id = ft.user_id and fm.status = 'active'
      )
  )
  select e.id, e.kind, e.title, e.starts_at, e.ends_at, e.court, e.location, e.updated_at,
         m.title, m.reference, c.name
  from t
  join public.matter_events e on e.firm_id = t.firm_id
  join public.matters m on m.id = e.matter_id and m.firm_id = e.firm_id
  left join public.clients c on c.id = m.client_id and c.firm_id = m.firm_id
  where e.status = 'scheduled'
    and e.starts_at >= now() - interval '30 days'
    and e.starts_at <= now() + interval '400 days'
    and (
      not m.is_restricted
      or exists (select 1 from public.firm_memberships fm where fm.firm_id = t.firm_id and fm.user_id = t.user_id and fm.status = 'active' and fm.role = 'owner')
      or exists (select 1 from public.matter_access_grants g where g.matter_id = m.id and g.firm_id = m.firm_id and g.user_id = t.user_id)
    )
  order by e.starts_at
  limit 1000;
$$;

revoke all on function public.create_calendar_feed_token(uuid) from public, anon;
revoke all on function public.revoke_calendar_feed_token(uuid) from public, anon;
revoke all on function public.calendar_feed_events(text) from public;
grant execute on function public.create_calendar_feed_token(uuid) to authenticated;
grant execute on function public.revoke_calendar_feed_token(uuid) to authenticated;
grant execute on function public.calendar_feed_events(text) to anon, authenticated;
