-- Apply a matter checklist as one atomic operation. A failed insert must not
-- leave a partially-created legal workflow behind.
create or replace function public.create_firm_tasks_batch(
  _firm_id uuid,
  _matter_id uuid,
  _assignee_id uuid,
  _tasks jsonb
)
returns setof public.tasks
language plpgsql
security invoker
set search_path = public
as $$
declare
  requested_count integer;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  if _matter_id is null or not exists (
    select 1 from public.matters m
    where m.id = _matter_id and m.firm_id = _firm_id
      and public.can_access_matter(m.id)
  ) then
    raise exception 'Matter not found or access is restricted.';
  end if;

  if _assignee_id is null or not exists (
    select 1 from public.firm_memberships fm
    where fm.firm_id = _firm_id and fm.user_id = _assignee_id and fm.status = 'active'
  ) then
    raise exception 'Choose an active member of this firm as the assignee.';
  end if;

  if _tasks is null or jsonb_typeof(_tasks) <> 'array' then
    raise exception 'Checklist tasks must be supplied as an array.';
  end if;
  requested_count := jsonb_array_length(_tasks);
  if requested_count < 1 or requested_count > 50 then
    raise exception 'A checklist must contain between 1 and 50 tasks.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(_tasks) as entries(value)
    where jsonb_typeof(value) <> 'object'
      or coalesce(length(btrim(value->>'title')), 0) < 1
      or length(btrim(value->>'title')) > 200
      or coalesce(value->>'due_at', '') = ''
  ) then
    raise exception 'Every checklist task needs a title and due date.';
  end if;

  return query
  insert into public.tasks (firm_id, matter_id, title, due_at, assignee_id, created_by)
  select _firm_id, _matter_id, btrim(input.title), input.due_at, _assignee_id, auth.uid()
  from jsonb_to_recordset(_tasks) as input(title text, due_at timestamptz)
  returning public.tasks.*;
end;
$$;

revoke all on function public.create_firm_tasks_batch(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.create_firm_tasks_batch(uuid, uuid, uuid, jsonb) to authenticated;
comment on function public.create_firm_tasks_batch(uuid, uuid, uuid, jsonb) is
  'Creates a complete matter checklist transactionally for an active firm member with access to the matter and an active firm assignee.';
