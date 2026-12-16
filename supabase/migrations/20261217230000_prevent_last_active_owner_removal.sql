-- A firm must never be left without an active owner. Serialize owner-removal
-- attempts per firm so concurrent updates cannot demote the last two owners.
create or replace function public.prevent_last_active_firm_owner_removal()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  _firm uuid;
  _remaining integer;
begin
  -- Allow cascading membership removal when the parent firm itself is deleted.
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.role <> 'owner'
      or old.status <> 'active'
      or (new.role = 'owner' and new.status = 'active') then
      return new;
    end if;
  elsif tg_op = 'DELETE' then
    if old.role <> 'owner' or old.status <> 'active' then
      return old;
    end if;
  end if;

  _firm := old.firm_id;
  perform pg_advisory_xact_lock(hashtextextended(_firm::text, 0));

  select count(*)::integer
    into _remaining
    from public.firm_memberships m
   where m.firm_id = _firm
     and m.id <> old.id
     and m.role = 'owner'
     and m.status = 'active';

  if _remaining = 0 then
    raise exception using
      errcode = '23514',
      message = 'A firm must retain at least one active owner.';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists firm_memberships_prevent_last_owner on public.firm_memberships;
create trigger firm_memberships_prevent_last_owner
before update of role, status or delete
on public.firm_memberships
for each row
execute function public.prevent_last_active_firm_owner_removal();

comment on function public.prevent_last_active_firm_owner_removal() is
  'Prevents demotion, suspension or deletion of the last active firm owner; serializes concurrent owner-removal attempts per firm.';
