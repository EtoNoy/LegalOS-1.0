-- Return complete payment totals for the supplied firm invoices.
-- The UI uses this aggregate rather than assuming its first 100 payment rows are complete.
create or replace function public.get_invoice_payment_totals(
  _firm_id uuid,
  _invoice_ids uuid[]
) returns table (invoice_id uuid, paid_cents bigint)
language plpgsql
security definer
set search_path = public, pg_temp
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
  where p.firm_id = _firm_id
    and p.invoice_id = any(_invoice_ids)
  group by p.invoice_id;
end;
$$;

revoke all on function public.get_invoice_payment_totals(uuid, uuid[]) from public, anon;
grant execute on function public.get_invoice_payment_totals(uuid, uuid[]) to authenticated;
comment on function public.get_invoice_payment_totals(uuid, uuid[]) is
  'Returns complete per-invoice payment totals for active owners and solicitors without exposing cross-firm payment rows.';
