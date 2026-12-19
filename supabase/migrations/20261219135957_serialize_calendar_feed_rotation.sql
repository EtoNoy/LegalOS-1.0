-- Fail safely if a duplicate exists. Never select a surviving bearer link on
-- the user's behalf. A bounded wait avoids blocking other work during rollout.
set local lock_timeout = '3s';

create unique index calendar_feed_tokens_one_active
  on public.calendar_feed_tokens (firm_id, user_id) where revoked_at is null;

create or replace function public.create_calendar_feed_token(_firm uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  _user uuid := auth.uid();
  _token text;
begin
  -- A membership exists even when there is no previous token to lock.
  perform 1 from public.firm_memberships
    where firm_id = _firm and user_id = _user and status = 'active'
    for update;
  if not found then
    raise exception 'Your firm membership is not active.';
  end if;
  update public.calendar_feed_tokens set revoked_at = clock_timestamp()
    where firm_id = _firm and user_id = _user and revoked_at is null;
  _token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.calendar_feed_tokens (firm_id, user_id, token_hash, created_at)
    values (_firm, _user, encode(sha256(convert_to(_token, 'UTF8')), 'hex'), clock_timestamp());
  return _token;
end;
$$;

create or replace function public.revoke_calendar_feed_token(_firm uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  _user uuid := auth.uid();
begin
  perform 1 from public.firm_memberships
    where firm_id = _firm and user_id = _user and status = 'active'
    for update;
  if not found then
    raise exception 'Your firm membership is not active.';
  end if;
  update public.calendar_feed_tokens set revoked_at = clock_timestamp()
    where firm_id = _firm and user_id = _user and revoked_at is null;
end;
$$;

revoke all on function public.create_calendar_feed_token(uuid), public.revoke_calendar_feed_token(uuid) from public, anon;
grant execute on function public.create_calendar_feed_token(uuid), public.revoke_calendar_feed_token(uuid) to authenticated;
