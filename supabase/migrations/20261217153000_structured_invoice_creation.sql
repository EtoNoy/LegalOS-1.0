-- Structured invoice creation with server-calculated totals and firm billing defaults.
alter table public.invoices
  add column if not exists client_id uuid,
  add column if not exists issued_on date not null default current_date,
  add column if not exists subtotal_cents bigint not null default 0 check (subtotal_cents >= 0),
  add column if not exists tax_cents bigint not null default 0 check (tax_cents >= 0),
  add column if not exists tax_rate numeric(7,4) not null default 0 check (tax_rate between 0 and 100),
  add column if not exists notes text,
  add column if not exists creation_key uuid,
  add column if not exists tax_label text not null default 'GST' check (length(trim(tax_label)) between 1 and 40),
  add column if not exists issued_at timestamptz;

create unique index invoices_firm_creation_key_idx on public.invoices(firm_id, creation_key) where creation_key is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'invoices_client_id_firm_id_fkey') then
    alter table public.invoices add constraint invoices_client_id_firm_id_fkey
      foreign key (client_id, firm_id) references public.clients(id, firm_id);
  end if;
end $$;

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  invoice_id uuid not null,
  description text not null check (length(trim(description)) between 1 and 500),
  quantity numeric(12,3) not null check (quantity > 0 and quantity <= 1000000),
  unit_price_cents bigint not null check (unit_price_cents >= 0),
  line_total_cents bigint not null check (line_total_cents >= 0),
  position integer not null check (position between 0 and 99),
  created_at timestamptz not null default now(),
  foreign key (invoice_id, firm_id) references public.invoices(id, firm_id) on delete cascade,
  unique (invoice_id, position)
);
create index invoice_items_invoice_idx on public.invoice_items(firm_id, invoice_id, position);
create trigger invoice_items_audit after insert or update or delete on public.invoice_items
  for each row execute function public.write_audit_event();
alter table public.invoice_items enable row level security;
grant select on public.invoice_items to authenticated;
revoke insert, update, delete on public.invoice_items from anon, authenticated;
create policy "Lawyers read invoice items" on public.invoice_items for select to authenticated
using (
  public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
  and exists (
    select 1 from public.invoices i
    where i.id = invoice_items.invoice_id and i.firm_id = invoice_items.firm_id
      and (i.matter_id is null or public.can_access_matter(i.matter_id))
  )
);

create table public.firm_invoice_counters (
  firm_id uuid primary key references public.firms(id) on delete cascade,
  next_number bigint not null check (next_number > 0)
);
alter table public.firm_invoice_counters enable row level security;
revoke all on public.firm_invoice_counters from public, anon, authenticated;
grant all on public.firm_invoice_counters to service_role;

create or replace function public.get_firm_billing_defaults(_firm uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare settings jsonb;
begin
  if auth.uid() is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Billing access is restricted to firm owners and solicitors.' using errcode = '42501';
  end if;
  select coalesce(billing, '{}'::jsonb) into settings from public.firm_settings where firm_id = _firm;
  settings := coalesce(settings, '{}'::jsonb);
  return jsonb_build_object(
    'currency', case when upper(coalesce(settings ->> 'currency','AUD')) in ('AUD','NZD','USD','GBP') then upper(coalesce(settings ->> 'currency','AUD')) else 'AUD' end,
    'taxLabel', left(coalesce(nullif(trim(settings ->> 'taxLabel'),''), 'GST'), 40),
    'taxRate', least(100, case when coalesce(settings ->> 'taxRate','') ~ '^[0-9]+([.][0-9]{1,4})?$' then (settings ->> 'taxRate')::numeric else 0 end),
    'paymentTermsDays', greatest(0, least(365, case when coalesce(settings ->> 'paymentTermsDays','') ~ '^[0-9]{1,3}$' then (settings ->> 'paymentTermsDays')::integer else 14 end)),
    'invoicePrefix', coalesce(nullif(settings ->> 'invoicePrefix',''), 'INV'),
    'paymentInstructions', coalesce(settings ->> 'paymentInstructions','')
  );
end;
$$;
revoke all on function public.get_firm_billing_defaults(uuid) from public, anon;
grant execute on function public.get_firm_billing_defaults(uuid) to authenticated;


create or replace function public.get_firm_invoice_items(_firm uuid, _invoice uuid)
returns table (
  id uuid, description text, quantity numeric, unit_price_cents bigint,
  line_total_cents bigint, position integer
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
    select li.id, li.description, li.quantity, li.unit_price_cents, li.line_total_cents, li.position
    from public.invoice_items li
    where li.firm_id = _firm and li.invoice_id = _invoice
    order by li.position;
end;
$$;
revoke all on function public.get_firm_invoice_items(uuid, uuid) from public, anon;
grant execute on function public.get_firm_invoice_items(uuid, uuid) to authenticated;

create or replace function public.create_firm_invoice(
  _firm uuid, _matter uuid, _client uuid, _issued_on date, _due_on date, _notes text, _items jsonb, _idempotency_key uuid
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
begin
  if actor is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Billing access is restricted to firm owners and solicitors.' using errcode = '42501';
  end if;
  if _idempotency_key is null then
    raise exception 'An invoice creation key is required.' using errcode = '22023';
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

  select coalesce(fs.billing, '{}'::jsonb) into settings from public.firm_settings fs where fs.firm_id = _firm;
  settings := coalesce(settings, '{}'::jsonb);
  currency_code := upper(coalesce(nullif(settings ->> 'currency',''), 'AUD'));
  if currency_code !~ '^[A-Z]{3}$' then currency_code := 'AUD'; end if;
  invoice_prefix := left(regexp_replace(coalesce(nullif(settings ->> 'invoicePrefix',''), 'INV'), '[^A-Za-z0-9-]', '', 'g'), 12);
  if invoice_prefix = '' then invoice_prefix := 'INV'; end if;
  tax_rate_value := greatest(0, least(100, case when coalesce(settings ->> 'taxRate','') ~ '^[0-9]+([.][0-9]{1,4})?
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
    if item_quantity is null or item_unit_price is null or item_quantity <= 0 or item_quantity > 1000000 or item_quantity <> round(item_quantity, 3)
      or item_unit_price < 0 or item_unit_price > 9000000000000000 then
      raise exception 'Line item quantity or unit price is outside the permitted range.' using errcode = '22023';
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

  perform pg_advisory_xact_lock(hashtextextended(_firm::text, 0));
  select i.id into invoice_id from public.invoices i
    where i.firm_id = _firm and i.creation_key = _idempotency_key;
  if found then return invoice_id; end if;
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
    insert into public.invoice_items(firm_id, invoice_id, description, quantity, unit_price_cents, line_total_cents, position)
    values (_firm, invoice_id, item_description, item_quantity, item_unit_price, item_total, item_position);
    item_position := item_position + 1;
  end loop;
  return invoice_id;
end;
$$;
revoke all on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) from public, anon;
grant execute on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) to authenticated;
comment on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) is
  'Creates a draft invoice atomically; validates firm/matter/client access, applies saved billing defaults, allocates a firm-unique invoice number and calculates all totals server-side.';
 then (settings ->> 'taxRate')::numeric else 0 end));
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
    if item_quantity is null or item_unit_price is null or item_quantity <= 0 or item_quantity > 1000000 or item_quantity <> round(item_quantity, 3)
      or item_unit_price < 0 or item_unit_price > 9000000000000000 then
      raise exception 'Line item quantity or unit price is outside the permitted range.' using errcode = '22023';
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

  perform pg_advisory_xact_lock(hashtextextended(_firm::text, 0));
  select i.id into invoice_id from public.invoices i
    where i.firm_id = _firm and i.creation_key = _idempotency_key;
  if found then return invoice_id; end if;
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
    issued_on, due_on, subtotal_cents, tax_cents, tax_rate, notes, creation_key
  ) values (
    _firm, _matter, resolved_client, invoice_number, total, currency_code, 'draft',
    coalesce(_issued_on, current_date), coalesce(_due_on, coalesce(_issued_on, current_date) + payment_terms),
    subtotal, tax_amount, tax_rate_value, nullif(trim(coalesce(_notes,'')), ''), _idempotency_key
  ) returning id into invoice_id;

  for item in select value from jsonb_array_elements(_items) loop
    item_description := trim(item ->> 'description');
    item_quantity := (item ->> 'quantity')::numeric;
    item_unit_price := (item ->> 'unitPriceCents')::bigint;
    item_total := round(item_quantity * item_unit_price)::bigint;
    insert into public.invoice_items(firm_id, invoice_id, description, quantity, unit_price_cents, line_total_cents, position)
    values (_firm, invoice_id, item_description, item_quantity, item_unit_price, item_total, item_position);
    item_position := item_position + 1;
  end loop;
  return invoice_id;
end;
$$;
revoke all on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) from public, anon;
grant execute on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) to authenticated;
comment on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) is
  'Creates a draft invoice atomically; validates firm/matter/client access, applies saved billing defaults, allocates a firm-unique invoice number and calculates all totals server-side.';


create or replace function public.issue_firm_invoice(_firm uuid, _invoice uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invoice_matter uuid;
  invoice_client uuid;
  invoice_status text;
  invoice_total bigint;
  line_count integer;
begin
  if auth.uid() is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Billing access is restricted to firm owners and solicitors.' using errcode = '42501';
  end if;
  select i.matter_id, i.client_id, i.status, i.amount_cents
    into invoice_matter, invoice_client, invoice_status, invoice_total
  from public.invoices i where i.id = _invoice and i.firm_id = _firm;
  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;
  if invoice_status = 'sent' then return _invoice; end if;
  if invoice_status <> 'draft' then
    raise exception 'Only draft invoices can be issued.' using errcode = '22023';
  end if;
  if invoice_client is null then
    raise exception 'Link a client before issuing this invoice.' using errcode = '22023';
  end if;
  if invoice_matter is not null and not public.can_access_matter(invoice_matter) then
    raise exception 'This invoice is restricted by matter access controls.' using errcode = '42501';
  end if;
  if invoice_total <= 0 then
    raise exception 'An invoice must have a positive total before it can be issued.' using errcode = '22023';
  end if;
  select count(*) into line_count from public.invoice_items li
    where li.firm_id = _firm and li.invoice_id = _invoice;
  if line_count = 0 then
    raise exception 'An invoice needs at least one line item before it can be issued.' using errcode = '22023';
  end if;
  update public.invoices set status = 'sent', issued_at = now()
    where id = _invoice and firm_id = _firm and status = 'draft';
  return _invoice;
end;
$$;
revoke all on function public.issue_firm_invoice(uuid, uuid) from public, anon;
grant execute on function public.issue_firm_invoice(uuid, uuid) to authenticated;
comment on function public.issue_firm_invoice(uuid, uuid) is
  'Transitions a valid draft invoice to issued status; does not email the client or initiate payment processing.';
