-- Aggregate all accessible invoices in one snapshot. Send decimal strings so
-- combined amounts above Number.MAX_SAFE_INTEGER retain every cent.
create function public.client_fee_balances(_firm uuid, _client uuid, _as_of date, _matter uuid default null)
returns table(currency text, outstanding_cents text, overdue_cents text, open_invoices bigint, overdue_invoices bigint)
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if auth.uid() is null or public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) is not true
     or not exists (select 1 from public.clients c where c.firm_id = _firm and c.id = _client)
     or (_matter is not null and not exists (
       select 1 from public.matters m where m.firm_id = _firm and m.client_id = _client and m.id = _matter
     )) then
    raise exception 'Billing scope unavailable.' using errcode = '42501';
  end if;
  if _as_of is null or not isfinite(_as_of) then
    raise exception 'A valid reporting date is required.' using errcode = '22023';
  end if;

  return query
  with eligible as (
    select i.id, i.currency::text as code, i.due_on, i.amount_cents
    from public.invoices i
    left join public.matters m on m.id = i.matter_id and m.firm_id = i.firm_id
    where i.firm_id = _firm and i.status not in ('draft','paid','void')
      and (_matter is null or i.matter_id = _matter)
      and ((i.matter_id is null and i.client_id = _client) or m.client_id = _client)
  ), balances as (
    select e.id, e.code, e.due_on,
      e.amount_cents::numeric - coalesce(sum(p.amount_cents::numeric),0) as balance
    from eligible e left join public.payments p on p.invoice_id = e.id and p.firm_id = _firm
    group by e.id, e.code, e.due_on, e.amount_cents
  )
  select b.code, sum(b.balance)::text,
    coalesce(sum(b.balance) filter (where b.due_on < _as_of),0)::text,
    count(*), count(*) filter (where b.due_on < _as_of)
  from balances b where b.balance > 0 group by b.code order by b.code;
end;
$$;
revoke all on function public.client_fee_balances(uuid,uuid,date,uuid) from public, anon, authenticated;
grant execute on function public.client_fee_balances(uuid,uuid,date,uuid) to authenticated;
