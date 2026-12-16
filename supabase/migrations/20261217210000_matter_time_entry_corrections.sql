-- Correct or remove time entries without bypassing the table's RLS policies.
-- SECURITY INVOKER is deliberate: UPDATE/DELETE remain subject to the caller's
-- own-entry or owner/solicitor policies and the restrictive matter ethical wall.
create or replace function public.update_matter_time_entry(
  _firm_id uuid,
  _entry_id uuid,
  _matter_id uuid,
  _description text,
  _duration_minutes integer,
  _work_date date,
  _billable boolean
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  updated_entry public.matter_time_entries%rowtype;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if not public.can_access_matter(_matter_id) then
    raise exception 'Matter not found or access is restricted.';
  end if;
  if _description is null or char_length(btrim(_description)) not between 1 and 1000 then
    raise exception 'Enter a description of between 1 and 1000 characters.';
  end if;
  if _duration_minutes is null or _duration_minutes not between 1 and 1440 then
    raise exception 'Time must be between 1 minute and 24 hours.';
  end if;
  if _work_date is null or _work_date > (now() at time zone 'Australia/Sydney')::date then
    raise exception 'Time entries cannot be dated in the future.';
  end if;
  update public.matter_time_entries
  set description = btrim(_description),
      duration_minutes = _duration_minutes,
      work_date = _work_date,
      billable = coalesce(_billable, true)
  where id = _entry_id and firm_id = _firm_id and matter_id = _matter_id
  returning * into updated_entry;
  if not found then
    raise exception 'Time entry not found or you do not have permission to correct it.';
  end if;
  return to_jsonb(updated_entry);
end;
$$;

create or replace function public.delete_matter_time_entry(
  _firm_id uuid,
  _entry_id uuid,
  _matter_id uuid
) returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  deleted_id uuid;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if not public.can_access_matter(_matter_id) then
    raise exception 'Matter not found or access is restricted.';
  end if;
  delete from public.matter_time_entries
  where id = _entry_id and firm_id = _firm_id and matter_id = _matter_id
  returning id into deleted_id;
  if not found then
    raise exception 'Time entry not found or you do not have permission to remove it.';
  end if;
  return deleted_id;
end;
$$;

revoke all on function public.update_matter_time_entry(uuid, uuid, uuid, text, integer, date, boolean) from public, anon;
revoke all on function public.delete_matter_time_entry(uuid, uuid, uuid) from public, anon;
grant execute on function public.update_matter_time_entry(uuid, uuid, uuid, text, integer, date, boolean) to authenticated;
grant execute on function public.delete_matter_time_entry(uuid, uuid, uuid) to authenticated;

comment on function public.update_matter_time_entry(uuid, uuid, uuid, text, integer, date, boolean) is
  'Corrects a matter time entry as the authenticated caller; SECURITY INVOKER preserves table RLS and audit triggers.';
comment on function public.delete_matter_time_entry(uuid, uuid, uuid) is
  'Removes a matter time entry as the authenticated caller; SECURITY INVOKER preserves table RLS and audit triggers.';
