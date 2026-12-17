-- Enforce the last-active-owner invariant in the database, not only in the UI.
-- Locking the parent firm row serialises concurrent membership changes for this firm.
create or replace function public.prevent_last_active_firm_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  remaining_active_owners bigint;
begin
  if tg_op = 'UPDATE' then
    if old.role::text <> 'owner' or old.status::text <> 'active'
      or (new.role::text = 'owner' and new.status::text = 'active') then
      return new;
    end if;
  elsif tg_op = 'DELETE' then
    if old.role::text <> 'owner' or old.status::text <> 'active' then
      return old;
    end if;
  end if;

  perform 1
  from public.firms
  where id = old.firm_id
  for update;

  select count(*)
  into remaining_active_owners
  from public.firm_memberships
  where firm_id = old.firm_id
    and id <> old.id
    and role::text = 'owner'
    and status::text = 'active';

  if remaining_active_owners = 0 then
    raise exception 'A firm must retain at least one active owner.'
      using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_last_active_firm_owner_removal() from public, anon, authenticated;

drop trigger if exists prevent_last_active_firm_owner_removal on public.firm_memberships;
create trigger prevent_last_active_firm_owner_removal
before update of role, status or delete
on public.firm_memberships
for each row
execute function public.prevent_last_active_firm_owner_removal();

comment on function public.prevent_last_active_firm_owner_removal() is
  'Prevents removal, suspension or demotion of the final active firm owner. Serialises changes by locking the parent firm row.';
