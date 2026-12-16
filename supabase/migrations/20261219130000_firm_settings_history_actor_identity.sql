-- Include the responsible account identity in the owner-only settings history.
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
    'id', recent.id,
    'section', recent.section,
    'actor_id', recent.actor_id,
    'actor_name', coalesce(profiles.full_name, 'Former member or unavailable account'),
    'previous_value', recent.previous_value,
    'new_value', recent.new_value,
    'created_at', recent.created_at
  ) order by recent.created_at desc, recent.id desc), '[]'::jsonb)
  into result
  from (
    select id, section, actor_id, previous_value, new_value, created_at
    from public.firm_settings_history
    where firm_id = _firm
    order by created_at desc, id desc
    limit 100
  ) recent
  left join public.profiles profiles on profiles.id = recent.actor_id;
  return result;
end;
$$;

revoke all on function public.get_firm_settings_history(uuid) from public, anon;
grant execute on function public.get_firm_settings_history(uuid) to authenticated;
