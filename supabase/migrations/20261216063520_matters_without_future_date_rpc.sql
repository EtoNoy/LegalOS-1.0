-- Compute active matters without a future scheduled date in one RLS-aware query.
-- This avoids silently truncating the Today warning at fixed matter/event row limits.
create or replace function public.get_matters_without_future_date(_firm_id uuid)
returns table (
  id uuid,
  title text,
  reference text,
  status text
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select m.id, m.title, m.reference, m.status
  from public.matters m
  where m.firm_id = _firm_id
    and m.status <> 'closed'
    and public.is_firm_member(_firm_id)
    and not exists (
      select 1
      from public.matter_events e
      where e.firm_id = _firm_id
        and e.matter_id = m.id
        and e.status = 'scheduled'
        and e.starts_at >= now()
    )
  order by m.created_at asc, m.id asc;
$$;

revoke all on function public.get_matters_without_future_date(uuid) from public, anon;
grant execute on function public.get_matters_without_future_date(uuid) to authenticated;
comment on function public.get_matters_without_future_date(uuid) is
  'Lists active matters with no future scheduled event. Runs as the caller so matter and event RLS, including ethical walls, remain in force.';
