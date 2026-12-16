-- Ensure the owner-only history RPC remains invoker-secured and reads immutable actor snapshots.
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

revoke all on function public.get_firm_settings_history(uuid) from public, anon;
grant execute on function public.get_firm_settings_history(uuid) to authenticated;
