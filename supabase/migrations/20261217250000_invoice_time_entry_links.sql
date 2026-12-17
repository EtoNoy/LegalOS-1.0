-- Link billable matter time to invoice lines so a recorded entry cannot be billed twice.
alter table public.invoice_items
  add column if not exists source_time_entry_id uuid
  references public.matter_time_entries(id) on delete restrict;

alter table public.invoices
  add column if not exists voided_at timestamptz,
  add column if not exists void_reason text check (void_reason is null or length(trim(void_reason)) between 1 and 1000);

create unique index if not exists invoice_items_source_time_entry_unique
  on public.invoice_items(source_time_entry_id)
  where source_time_entry_id is not null;

drop function if exists public.get_firm_invoice_items(uuid, uuid);
create or replace function public.get_firm_invoice_items(_firm uuid, _invoice uuid)
returns table (
  id uuid, description text, quantity numeric, unit_price_cents bigint,
  line_total_cents bigint, position integer, source_time_entry_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare invoice_matter uuid;
begin
  if auth.uid() is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Billing access is restricted to firm owners and solicitors.' using errcode = '42501';
  end if;
  select i.matter_id into invoice_matter from public.invoices i
  where i.id = _invoice and i.firm_id = _firm;
  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;
  if invoice_matter is not null and not public.can_access_matter(invoice_matter) then
    raise exception 'This invoice is restricted by matter access controls.' using errcode = '42501';
  end if;
  return query
    select li.id, li.description, li.quantity, li.unit_price_cents, li.line_total_cents, li.position, li.source_time_entry_id
    from public.invoice_items li
    where li.firm_id = _firm and li.invoice_id = _invoice
    order by li.position;
end;
$$;

revoke all on function public.get_firm_invoice_items(uuid, uuid) from public, anon;
grant execute on function public.get_firm_invoice_items(uuid, uuid) to authenticated;

create or replace function public.create_firm_invoice(
  _firm uuid, _matter uuid, _client uuid, _issued_on date, _due_on date,
  _notes text, _items jsonb, _idempotency_key uuid
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  settings jsonb;
  currency_code text;
  invoice_prefix text;
  tax_rate_value numeric(7,4);
  tax_label_value text;
  payment_terms integer;
  invoice_id uuid;
  invoice_number text;
  next_value bigint;
  subtotal bigint := 0;
  tax_amount bigint := 0;
  total bigint := 0;
  item jsonb;
  item_count integer;
  item_description text;
  item_quantity numeric(12,3);
  item_unit_price bigint;
  item_total bigint;
  item_total_numeric numeric;
  item_position integer := 0;
  resolved_client uuid;
  existing_matter uuid;
  item_time_entry_id uuid;
  used_time_entry_ids uuid[] := '{}'::uuid[];
begin
  if actor is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Billing access is restricted to firm owners and solicitors.' using errcode = '42501';
  end if;
  if _idempotency_key is null then
    raise exception 'An invoice creation key is required.' using errcode = '22023';
  end if;

  -- Acquire the firm invoice lock before checking time-entry links so retries return the original invoice.
  perform pg_advisory_xact_lock(hashtextextended(_firm::text, 0));
  select i.id, i.matter_id into invoice_id, existing_matter from public.invoices i
    where i.firm_id = _firm and i.creation_key = _idempotency_key;
  if found then
    if existing_matter is not null and not public.can_access_matter(existing_matter) then
      raise exception 'This invoice is restricted by matter access controls.' using errcode = '42501';
    end if;
    return invoice_id;
  end if;
  if _items is null or jsonb_typeof(_items) <> 'array' then
    raise exception 'Add at least one invoice line item.' using errcode = '22023';
  end if;
  item_count := jsonb_array_length(_items);
  if item_count < 1 or item_count > 100 then
    raise exception 'An invoice must contain between 1 and 100 line items.' using errcode = '22023';
  end if;
  if _due_on is not null and _issued_on is not null and _due_on < _issued_on then
    raise exception 'The due date cannot be earlier than the issue date.' using errcode = '22023';
  end if;
  if _notes is not null and length(_notes) > 5000 then
    raise exception 'Invoice notes cannot exceed 5,000 characters.' using errcode = '22023';
  end if;

  if _matter is null and _client is null then
    raise exception 'Select a client or a matter before creating an invoice.' using errcode = '22023';
  end if;
  if _matter is not null then
    select m.client_id into resolved_client from public.matters m
    where m.id = _matter and m.firm_id = _firm;
    if not found or not public.can_access_matter(_matter) then
      raise exception 'The selected matter is unavailable or restricted.' using errcode = '42501';
    end if;
    if _client is not null and resolved_client is distinct from _client then
      raise exception 'The selected client does not belong to this matter.' using errcode = '22023';
    end if;
  else
    resolved_client := _client;
  end if;
  if resolved_client is not null and not exists (
    select 1 from public.clients c where c.id = resolved_client and c.firm_id = _firm
  ) then
    raise exception 'The selected client does not belong to this firm.' using errcode = '22023';
  end if;

  select coalesce(fs.billing, '{}'::jsonb) into settings
  from public.firm_settings fs where fs.firm_id = _firm;
  settings := coalesce(settings, '{}'::jsonb);
  currency_code := upper(coalesce(nullif(settings ->> 'currency',''), 'AUD'));
  if currency_code not in ('AUD','NZD','USD','GBP') then currency_code := 'AUD'; end if;
  invoice_prefix := left(regexp_replace(coalesce(nullif(settings ->> 'invoicePrefix',''), 'INV'), '[^A-Za-z0-9-]', '', 'g'), 12);
  if invoice_prefix = '' then invoice_prefix := 'INV'; end if;
  tax_rate_value := greatest(0, least(100, case when coalesce(settings ->> 'taxRate','') ~ '^[0-9]+([.][0-9]{1,4})?$' then (settings ->> 'taxRate')::numeric else 0 end));
  tax_label_value := left(coalesce(nullif(trim(settings ->> 'taxLabel'), ''), 'GST'), 40);
  payment_terms := greatest(0, least(365, case when coalesce(settings ->> 'paymentTermsDays','') ~ '^[0-9]{1,3}$' then (settings ->> 'paymentTermsDays')::integer else 14 end));

  for item in select value from jsonb_array_elements(_items) loop
    item_description := trim(coalesce(item ->> 'description',''));
    if item_description = '' or length(item_description) > 500 then
      raise exception 'Each line item needs a description of 1–500 characters.' using errcode = '22023';
    end if;
    begin
      item_quantity := (item ->> 'quantity')::numeric;
      if coalesce(item ->> 'unitPriceCents','') !~ '^[0-9]+$' then raise exception 'invalid unit price'; end if;
      item_unit_price := (item ->> 'unitPriceCents')::bigint;
    exception when others then
      raise exception 'Each line item needs a valid quantity and unit price.' using errcode = '22023';
    end;
    if item_quantity is null or item_unit_price is null or item_quantity <= 0 or item_quantity > 1000000
      or item_quantity <> round(item_quantity, 3) or item_unit_price < 0 or item_unit_price > 9000000000000000 then
      raise exception 'Line item quantity or unit price is outside the permitted range.' using errcode = '22023';
    end if;

    item_time_entry_id := null;
    if nullif(item ->> 'timeEntryId', '') is not null then
      begin
        item_time_entry_id := (item ->> 'timeEntryId')::uuid;
      exception when others then
        raise exception 'A linked time entry identifier is invalid.' using errcode = '22023';
      end;
      if _matter is null then
        raise exception 'Billable time entries can only be invoiced against their matter.' using errcode = '22023';
      end if;
      if item_time_entry_id = any(used_time_entry_ids) then
        raise exception 'A time entry cannot appear more than once on an invoice.' using errcode = '22023';
      end if;
      used_time_entry_ids := array_append(used_time_entry_ids, item_time_entry_id);
      perform 1 from public.matter_time_entries te
      where te.id = item_time_entry_id
        and te.firm_id = _firm
        and te.matter_id = _matter
        and te.billable
      for update;
      if not found then
        raise exception 'A selected time entry is unavailable, non-billable or belongs to another matter.' using errcode = '22023';
      end if;
      if exists (select 1 from public.invoice_items li where li.source_time_entry_id = item_time_entry_id) then
        raise exception 'A selected time entry is already attached to an invoice.' using errcode = '23505';
      end if;
    end if;
    item_total_numeric := round(item_quantity * item_unit_price);
    if item_total_numeric > 9000000000000000 then
      raise exception 'Invoice line total exceeds the supported amount.' using errcode = '22003';
    end if;
    item_total := item_total_numeric::bigint;
    if subtotal > 9000000000000000 - item_total then
      raise exception 'Invoice subtotal exceeds the supported amount.' using errcode = '22003';
    end if;
    subtotal := subtotal + item_total;
  end loop;

  tax_amount := round(subtotal * tax_rate_value / 100)::bigint;
  total := subtotal + tax_amount;
  if total > 9000000000000000 then
    raise exception 'Invoice total exceeds the supported amount.' using errcode = '22003';
  end if;

  insert into public.firm_invoice_counters(firm_id, next_number)
  values (
    _firm,
    coalesce((select max((substring(i.number from '([0-9]+)$'))::bigint) + 1
      from public.invoices i where i.firm_id = _firm and i.number ~ '[0-9]+$'), 1)
  ) on conflict (firm_id) do nothing;
  select next_number into next_value from public.firm_invoice_counters where firm_id = _firm for update;
  update public.firm_invoice_counters set next_number = next_value + 1 where firm_id = _firm;
  invoice_number := invoice_prefix || '-' || lpad(next_value::text, greatest(5, length(next_value::text)), '0');

  insert into public.invoices(
    firm_id, matter_id, client_id, number, amount_cents, currency, status,
    issued_on, due_on, subtotal_cents, tax_cents, tax_rate, tax_label, notes, creation_key
  ) values (
    _firm, _matter, resolved_client, invoice_number, total, currency_code, 'draft',
    coalesce(_issued_on, current_date), coalesce(_due_on, coalesce(_issued_on, current_date) + payment_terms),
    subtotal, tax_amount, tax_rate_value, tax_label_value, nullif(trim(coalesce(_notes,'')), ''), _idempotency_key
  ) returning id into invoice_id;

  for item in select value from jsonb_array_elements(_items) loop
    item_description := trim(item ->> 'description');
    item_quantity := (item ->> 'quantity')::numeric;
    item_unit_price := (item ->> 'unitPriceCents')::bigint;
    item_total := round(item_quantity * item_unit_price)::bigint;
    item_time_entry_id := nullif(item ->> 'timeEntryId', '')::uuid;
    insert into public.invoice_items(firm_id, invoice_id, description, quantity, unit_price_cents, line_total_cents, position, source_time_entry_id)
    values (_firm, invoice_id, item_description, item_quantity, item_unit_price, item_total, item_position, item_time_entry_id);
    item_position := item_position + 1;
  end loop;
  return invoice_id;
end;
$$;

revoke all on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) from public, anon;
grant execute on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) to authenticated;
comment on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) is
  'Creates a draft invoice atomically; validates firm/matter/client access, prevents duplicate time-entry billing, applies saved billing defaults, allocates a firm-unique invoice number and calculates totals server-side.';

create or replace function public.release_invoice_time_entry_links_on_void()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'void' and old.status is distinct from new.status then
    update public.invoice_items
    set source_time_entry_id = null
    where firm_id = new.firm_id
      and invoice_id = new.id
      and source_time_entry_id is not null;
  end if;
  return new;
end;
$$;

revoke all on function public.release_invoice_time_entry_links_on_void() from public, anon;
revoke all on function public.release_invoice_time_entry_links_on_void() from authenticated;

drop trigger if exists invoices_release_time_entry_links_on_void on public.invoices;
create trigger invoices_release_time_entry_links_on_void
after update of status on public.invoices
for each row execute function public.release_invoice_time_entry_links_on_void();

create or replace function public.void_firm_invoice(
  _firm uuid,
  _invoice uuid,
  _reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  invoice_matter uuid;
  invoice_status text;
begin
  if auth.uid() is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Billing access is restricted to firm owners and solicitors.' using errcode = '42501';
  end if;
  if _reason is null or length(trim(_reason)) < 1 or length(trim(_reason)) > 1000 then
    raise exception 'Provide a reason of 1–1,000 characters for voiding this invoice.' using errcode = '22023';
  end if;
  select i.matter_id, i.status into invoice_matter, invoice_status
  from public.invoices i
  where i.id = _invoice and i.firm_id = _firm
  for update;
  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;
  if invoice_matter is not null and not public.can_access_matter(invoice_matter) then
    raise exception 'This invoice is restricted by matter access controls.' using errcode = '42501';
  end if;
  if invoice_status = 'void' then
    return _invoice;
  end if;
  if invoice_status not in ('draft', 'sent') then
    raise exception 'Only draft or unpaid issued invoices can be voided. Paid or partially paid invoices require a separate credit process.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.payments p
    where p.firm_id = _firm and p.invoice_id = _invoice and p.amount_cents > 0
  ) then
    raise exception 'An invoice with recorded payments cannot be voided. Use a credit or refund workflow.' using errcode = '22023';
  end if;
  update public.invoices
  set status = 'void', voided_at = now(), void_reason = trim(_reason)
  where id = _invoice and firm_id = _firm;
  return _invoice;
end;
$;

revoke all on function public.void_firm_invoice(uuid, uuid, text) from public, anon;
grant execute on function public.void_firm_invoice(uuid, uuid, text) to authenticated;
comment on function public.void_firm_invoice(uuid, uuid, text) is
  'Voids a draft or unpaid issued invoice with an audit reason; refuses invoices with recorded payments and releases linked time entries through the invoice status trigger.';

comment on column public.invoice_items.source_time_entry_id is
  'Optional source matter time entry. A partial unique index prevents the same time entry from being billed twice; links are released when an invoice is voided.';


create or replace function public.get_firm_time_entry_billing_status(
  _firm uuid,
  _time_entry_ids uuid[]
)
returns table (
  time_entry_id uuid,
  invoice_id uuid,
  invoice_number text,
  invoice_status text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Time and billing records are restricted to firm owners and solicitors.' using errcode = '42501';
  end if;
  if coalesce(cardinality(_time_entry_ids), 0) > 1000 then
    raise exception 'Request no more than 1,000 time-entry billing statuses at once.' using errcode = '22023';
  end if;
  return query
    select li.source_time_entry_id, i.id, i.number, i.status
    from public.invoice_items li
    join public.invoices i on i.id = li.invoice_id and i.firm_id = li.firm_id
    where li.firm_id = _firm
      and li.source_time_entry_id = any(coalesce(_time_entry_ids, '{}'::uuid[]))
      and (i.matter_id is null or public.can_access_matter(i.matter_id));
end;
$$;

revoke all on function public.get_firm_time_entry_billing_status(uuid, uuid[]) from public, anon;
grant execute on function public.get_firm_time_entry_billing_status(uuid, uuid[]) to authenticated;
comment on function public.get_firm_time_entry_billing_status(uuid, uuid[]) is
  'Returns invoice links for requested firm time entries, enforcing owner/solicitor access and matter ethical walls.';
