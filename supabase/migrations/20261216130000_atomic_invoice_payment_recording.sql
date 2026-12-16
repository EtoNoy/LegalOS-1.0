-- Record an invoice payment and update its balance state atomically.
-- The invoice row lock serialises concurrent attempts before the balance is checked.
create or replace function public.record_invoice_payment(
  _firm_id uuid,
  _invoice_id uuid,
  _amount_cents bigint,
  _method text,
  _paid_on date
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  invoice_row public.invoices%rowtype;
  paid_total bigint;
  remaining bigint;
  payment_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Only firm owners and solicitors can record invoice payments';
  end if;
  if _amount_cents is null or _amount_cents <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;
  if _method is null or length(btrim(_method)) = 0 or length(_method) > 60 then
    raise exception 'Choose a valid payment method';
  end if;
  if _method not in ('bank_transfer', 'cash', 'card_external', 'cheque', 'other') then
    raise exception 'Choose a supported payment method';
  end if;
  if _paid_on is null or _paid_on > (now() at time zone 'Australia/Sydney')::date then
    raise exception 'Payment date cannot be in the future';
  end if;

  select * into invoice_row
  from public.invoices
  where id = _invoice_id and firm_id = _firm_id
  for update;

  if not found then
    raise exception 'Invoice not found';
  end if;
  if invoice_row.status in ('draft', 'void', 'paid') then
    raise exception 'This invoice cannot accept further payments';
  end if;

  select coalesce(sum(amount_cents), 0)::bigint into paid_total
  from public.payments
  where invoice_id = _invoice_id and firm_id = _firm_id;

  remaining := invoice_row.amount_cents - paid_total;
  if remaining <= 0 then
    raise exception 'This invoice has no outstanding balance';
  end if;
  if _amount_cents > remaining then
    raise exception 'Payment exceeds the outstanding invoice balance';
  end if;

  insert into public.payments (firm_id, invoice_id, amount_cents, method, paid_on)
  values (_firm_id, _invoice_id, _amount_cents, btrim(_method), _paid_on)
  returning id into payment_id;

  update public.invoices
  set status = case when _amount_cents = remaining then 'paid' else 'partially_paid' end
  where id = _invoice_id and firm_id = _firm_id;

  return payment_id;
end;
$$;

-- Prevent clients from bypassing the locked-balance RPC with direct table writes.
drop policy if exists "Lawyers create" on public.payments;
drop policy if exists "Lawyers update" on public.payments;
drop policy if exists "Owners delete" on public.payments;
revoke insert, update, delete on public.payments from authenticated;

revoke all on function public.record_invoice_payment(uuid, uuid, bigint, text, date) from public, anon;
grant execute on function public.record_invoice_payment(uuid, uuid, bigint, text, date) to authenticated;
comment on function public.record_invoice_payment(uuid, uuid, bigint, text, date) is
  'Atomic invoice payment entry. Explicitly authorises active owners/solicitors, locks the invoice, rejects overpayments and writes payment plus invoice status in one transaction.';
