-- Provide a purpose-built, privacy-aware firm roster. The profiles table
-- intentionally does not allow general cross-user reads, so querying it
-- directly silently omits colleague names and emails in the application.
create or replace function public.get_firm_member_directory(_firm_id uuid)
returns table (
  id uuid,
  user_id uuid,
  role public.firm_role,
  status public.membership_status,
  created_at timestamptz,
  full_name text,
  email text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  owner_access boolean;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  owner_access := public.has_firm_role(_firm_id, array['owner']::public.firm_role[]);

  return query
  select
    fm.id,
    fm.user_id,
    fm.role,
    fm.status,
    fm.created_at,
    p.full_name,
    case when owner_access or fm.user_id = auth.uid() then p.email else null end
  from public.firm_memberships fm
  left join public.profiles p on p.id = fm.user_id
  where fm.firm_id = _firm_id
    and (owner_access or fm.status = 'active')
  order by fm.created_at asc, fm.id asc;
end;
$$;

revoke all on function public.get_firm_member_directory(uuid) from public, anon;
grant execute on function public.get_firm_member_directory(uuid) to authenticated;
comment on function public.get_firm_member_directory(uuid) is
  'Returns a firm roster to active members. Only firm owners can see inactive memberships and colleague email addresses; other members receive active colleagues'' display names only.';
