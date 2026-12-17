-- Currency-aware firm-wide billing aggregates.
-- Never add monetary balances from different invoice currencies into one number.
create or replace function public.get_firm_billing_summary_by_currency(_firm_id uuid)
returns table (
  currency text,
  outstanding_invoices bigint,
  overdue_invoices bigint,
  outstanding_cents numeric,
  overdue_cents numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Only firm owners and solicitors can view billing summaries';
  end if;

  return query
  with payment_totals as (
    select p.invoice_id, sum(p.amount_cents)::numeric as paid_cents
    from public.payments p
    where p.firm_id = _firm_id
    group by p.invoice_id
  ), balances as (
    select
      upper(coalesce(nullif(trim(i.currency), ''), 'AUD')) as invoice_currency,
      i.due_on,
      i.amount_cents::numeric - coalesce(pt.paid_cents, 0) as balance_cents
    from public.invoices i
    left join payment_totals pt on pt.invoice_id = i.id
    where i.firm_id = _firm_id
      and i.status not in ('draft', 'paid', 'void')
  )
  select
    invoice_currency,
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
  from balances
  where balance_cents > 0
  group by invoice_currency
  order by invoice_currency;
end;
$$;

revoke all on function public.get_firm_billing_summary_by_currency(uuid) from public, anon;
grant execute on function public.get_firm_billing_summary_by_currency(uuid) to authenticated;
comment on function public.get_firm_billing_summary_by_currency(uuid) is
  'Returns exact firm-wide outstanding and overdue invoice balances grouped by invoice currency. Amounts are never summed across currencies.';
