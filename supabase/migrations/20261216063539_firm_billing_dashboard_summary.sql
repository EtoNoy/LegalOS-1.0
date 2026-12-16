-- Exact, unpaginated billing totals for the firm dashboard.
-- Aggregate payment rows once, then calculate outstanding balances across every
-- eligible invoice. The function returns no invoice/client-level information.
create index if not exists payments_firm_invoice_summary_idx
  on public.payments (firm_id, invoice_id);

create or replace function public.get_firm_billing_summary(_firm_id uuid)
returns table (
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
      i.due_on,
      i.amount_cents::numeric - coalesce(pt.paid_cents, 0) as balance_cents
    from public.invoices i
    left join payment_totals pt on pt.invoice_id = i.id
    where i.firm_id = _firm_id
      and i.status not in ('draft', 'paid', 'void')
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

revoke all on function public.get_firm_billing_summary(uuid) from public, anon;
grant execute on function public.get_firm_billing_summary(uuid) to authenticated;
comment on function public.get_firm_billing_summary(uuid) is
  'Returns exact firm-wide outstanding and overdue invoice counts and balances for active owners and solicitors. No individual invoice or client data is exposed.';
