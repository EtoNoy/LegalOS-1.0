-- SECURITY DEFINER billing aggregates bypass table RLS. Apply the same
-- matter ethical-wall predicate explicitly so firm-wide billing summaries and
-- payment totals cannot reveal activity on matters the caller cannot access.

create or replace function public.get_firm_billing_summary(_firm_id uuid)
returns table (
  outstanding_invoices bigint,
  overdue_invoices bigint,
  outstanding_cents numeric,
  overdue_cents numeric
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Only firm owners and solicitors can view billing summaries';
  end if;

  return query
  with visible_invoices as (
    select i.id, i.due_on, i.amount_cents, i.status
    from public.invoices i
    where i.firm_id = _firm_id
      and (i.matter_id is null or public.can_access_matter(i.matter_id))
  ),
  payment_totals as (
    select p.invoice_id, sum(p.amount_cents)::numeric as paid_cents
    from public.payments p
    join visible_invoices i on i.id = p.invoice_id
    where p.firm_id = _firm_id
    group by p.invoice_id
  ),
  balances as (
    select
      i.due_on,
      i.amount_cents::numeric - coalesce(pt.paid_cents, 0) as balance_cents
    from visible_invoices i
    left join payment_totals pt on pt.invoice_id = i.id
    where i.status not in ('draft', 'paid', 'void')
  )
  select
    count(*) filter (where balance_cents > 0),
    count(*) filter (
      where balance_cents > 0
        and due_on < (now() at time zone 'Australia/Sydney')::date
    ),
    coalesce(sum(balance_cents) filter (where balance_cents > 0), 0),
    coalesce(sum(balance_cents) filter (
      where balance_cents > 0
        and due_on < (now() at time zone 'Australia/Sydney')::date
    ), 0)
  from balances;
end;
$$;

create or replace function public.get_invoice_payment_totals(
  _firm_id uuid,
  _invoice_ids uuid[]
) returns table (invoice_id uuid, paid_cents bigint)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Only firm owners and solicitors can view invoice payment totals';
  end if;
  if _invoice_ids is null or cardinality(_invoice_ids) > 10000 then
    raise exception 'Invalid invoice selection';
  end if;

  return query
  select p.invoice_id, sum(p.amount_cents)::bigint
  from public.payments p
  join public.invoices i
    on i.id = p.invoice_id
    and i.firm_id = p.firm_id
  where p.firm_id = _firm_id
    and p.invoice_id = any(_invoice_ids)
    and (i.matter_id is null or public.can_access_matter(i.matter_id))
  group by p.invoice_id;
end;
$$;

comment on function public.get_firm_billing_summary(uuid) is
  'Returns billing aggregates for invoices the authenticated owner or solicitor can access, respecting matter ethical walls.';
comment on function public.get_invoice_payment_totals(uuid, uuid[]) is
  'Returns payment totals only for invoices the authenticated owner or solicitor can access, respecting matter ethical walls.';
