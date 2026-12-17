-- SECURITY DEFINER payment writes bypass the payments/invoices RLS policies.
-- Re-check matter access inside the idempotent write RPC, not only in the UI.
-- Lock the invoice and validate its ethical wall before idempotent replay as well.

create or replace function public.record_invoice_payment(
  _firm_id uuid,
  _invoice_id uuid,
  _amount_cents bigint,
  _method text,
  _paid_on date,
  _idempotency_key uuid
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  invoice_row public.invoices%rowtype;
  existing_payment public.payments%rowtype;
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
  if _idempotency_key is null then
    raise exception 'A payment request identifier is required';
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

  -- Serialize requests sharing a key even when they target different invoices.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(_firm_id::text || ':' || _idempotency_key::text, 0)
  );

  select * into invoice_row
  from public.invoices
  where id = _invoice_id and firm_id = _firm_id
  for update;

  if not found then
    raise exception 'Invoice not found';
  end if;
  if invoice_row.matter_id is not null
    and not public.can_access_matter(invoice_row.matter_id) then
    raise exception 'You do not have access to this matter invoice.';
  end if;

  -- Validate access before returning an idempotent replay result.
  select * into existing_payment
  from public.payments
  where firm_id = _firm_id and idempotency_key = _idempotency_key;
  if found then
    if existing_payment.invoice_id <> _invoice_id
      or existing_payment.amount_cents <> _amount_cents
      or existing_payment.method <> btrim(_method)
      or existing_payment.paid_on <> _paid_on then
      raise exception 'This payment request identifier was already used for different payment details.';
    end if;
    return existing_payment.id;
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

  insert into public.payments (firm_id, invoice_id, amount_cents, method, paid_on, idempotency_key)
  values (_firm_id, _invoice_id, _amount_cents, btrim(_method), _paid_on, _idempotency_key)
  returning id into payment_id;

  update public.invoices
  set status = case when _amount_cents = remaining then 'paid' else 'partially_paid' end
  where id = _invoice_id and firm_id = _firm_id;

  return payment_id;
end;
$$;

comment on function public.record_invoice_payment(uuid, uuid, bigint, text, date, uuid) is
  'Atomic idempotent invoice payment entry. Enforces matter ethical-wall access before creating or replaying a payment.';
