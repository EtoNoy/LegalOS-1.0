-- Serialize privileged matter writes with concurrent ethical-wall changes.
--
-- set_matter_access() locks the parent matter FOR UPDATE. These write RPCs
-- must take FOR SHARE on that same row before checking access and committing
-- a matter-bound write. This closes the check-then-write race while allowing
-- concurrent authorised work on the same matter.
--
-- Lock order is documented per function. Invoice writes lock invoice -> matter;
-- matter access administration locks matter only. Matter-event adjournment
-- locks event -> matter; matter access administration never locks events.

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
    -- Hold a shared lock until the invoice is committed. Owner access changes
    -- take FOR UPDATE on this row, so the access check cannot become stale.
    perform 1 from public.matters m
    where m.id = _matter and m.firm_id = _firm
    for share;
    if not found or not public.can_access_matter(_matter) then
      raise exception 'The selected matter is unavailable or restricted.' using errcode = '42501';
    end if;
    select m.client_id into resolved_client from public.matters m
    where m.id = _matter and m.firm_id = _firm;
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

create or replace function public.issue_firm_invoice(_firm uuid, _invoice uuid)
returns uuid language plpgsql security definer set search_path = ''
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
  from public.invoices i where i.id = _invoice and i.firm_id = _firm
  for update;
  if not found then raise exception 'Invoice not found.' using errcode = 'P0002'; end if;

  -- Lock and authorise the matter before the already-issued idempotent return.
  if invoice_matter is not null then
    perform 1 from public.matters m
    where m.id = invoice_matter and m.firm_id = _firm
    for share;
    if not found or not public.can_access_matter(invoice_matter) then
      raise exception 'This invoice is restricted by matter access controls.' using errcode = '42501';
    end if;
  end if;
  if invoice_status = 'sent' then return _invoice; end if;
  if invoice_status <> 'draft' then
    raise exception 'Only draft invoices can be issued.' using errcode = '22023';
  end if;
  if invoice_client is null then
    raise exception 'Link a client before issuing this invoice.' using errcode = '22023';
  end if;
  if invoice_total <= 0 then
    raise exception 'An invoice must have a positive total before it can be issued.' using errcode = '22023';
  end if;
  select count(*) into line_count from public.invoice_items li where li.firm_id = _firm and li.invoice_id = _invoice;
  if line_count = 0 then
    raise exception 'An invoice needs at least one line item before it can be issued.' using errcode = '22023';
  end if;
  update public.invoices set status = 'sent', issued_at = now()
    where id = _invoice and firm_id = _firm and status = 'draft';
  return _invoice;
end;
$$;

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

  -- Keep the matter lock through both access validation and payment commit.
  if invoice_row.matter_id is not null then
    perform 1 from public.matters m
    where m.id = invoice_row.matter_id and m.firm_id = _firm_id
    for share;
    if not found or not public.can_access_matter(invoice_row.matter_id) then
      raise exception 'You do not have access to this matter invoice.';
    end if;
  end if;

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

create or replace function public.record_matter_time_entry(
  _firm_id uuid,
  _matter_id uuid,
  _description text,
  _duration_minutes integer,
  _work_date date,
  _billable boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  entry public.matter_time_entries%rowtype;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  -- Serialize with set_matter_access(), which locks this row FOR UPDATE.
  perform 1 from public.matters m
  where m.id = _matter_id and m.firm_id = _firm_id
  for share;
  if not found or not public.can_access_matter(_matter_id) then
    raise exception 'Matter not found or access is restricted.';
  end if;

  if _description is null or char_length(btrim(_description)) not between 1 and 1000 then
    raise exception 'Enter a description of between 1 and 1000 characters.';
  end if;
  if _duration_minutes is null or _duration_minutes not between 1 and 1440 then
    raise exception 'Time must be between 1 minute and 24 hours.';
  end if;
  if _work_date is null or _work_date > (now() at time zone 'Australia/Sydney')::date then
    raise exception 'Time entries cannot be dated in the future.';
  end if;

  insert into public.matter_time_entries (
    firm_id, matter_id, user_id, description, duration_minutes, work_date, billable
  ) values (
    _firm_id, _matter_id, auth.uid(), btrim(_description),
    _duration_minutes, _work_date, coalesce(_billable, true)
  ) returning * into entry;

  return to_jsonb(entry);
end;
$$;

create or replace function public.adjourn_matter_event(
  _firm_id uuid,
  _event_id uuid,
  _kind text,
  _title text,
  _starts_at timestamptz,
  _ends_at timestamptz default null,
  _court text default null,
  _location text default null,
  _notes text default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  previous_event public.matter_events%rowtype;
  replacement_id uuid;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  select * into previous_event
  from public.matter_events
  where id = _event_id and firm_id = _firm_id
  for update;

  if not found then
    raise exception 'The court date could not be found.';
  end if;

  -- Serialize with restriction changes before checking and writing event data.
  perform 1 from public.matters m
  where m.id = previous_event.matter_id and m.firm_id = _firm_id
  for share;
  if not found or not public.can_access_matter(previous_event.matter_id) then
    raise exception 'You do not have access to this matter.';
  end if;
  if previous_event.status <> 'scheduled' then
    raise exception 'Only a scheduled court date can be adjourned.';
  end if;
  if _kind not in ('mention','hearing','sentence','bail','trial','conference','filing_deadline','disclosure_due','other') then
    raise exception 'Select a valid date type.';
  end if;
  if _title is null or char_length(btrim(_title)) not between 1 and 200 then
    raise exception 'Enter a valid title.';
  end if;
  if _starts_at is null or (_ends_at is not null and _ends_at < _starts_at) then
    raise exception 'Enter a valid date and time.';
  end if;

  update public.matter_events
  set status = 'adjourned'
  where id = previous_event.id;

  insert into public.matter_events (
    firm_id, matter_id, kind, title, starts_at, ends_at, court, location, notes, created_by
  ) values (
    _firm_id, previous_event.matter_id, _kind, btrim(_title), _starts_at, _ends_at,
    nullif(btrim(_court), ''), nullif(btrim(_location), ''), nullif(btrim(_notes), ''), auth.uid()
  ) returning id into replacement_id;

  return replacement_id;
end;
$$;

create or replace function public.record_document_version_checksum(
  _firm_id uuid,
  _version_id uuid,
  _content_sha256 text
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $
declare
  v public.document_versions%rowtype;
  target public.documents%rowtype;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  -- Follow the established document -> matter -> version lock order. The
  -- checksum is mutable upload metadata, so revoking matter access must
  -- serialize with this update just like version finalisation.
  select * into v
  from public.document_versions
  where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid();
  if not found or v.status <> 'uploading' then
    raise exception 'This document upload is no longer pending.';
  end if;

  select * into target
  from public.documents
  where id = v.document_id and firm_id = _firm_id
  for update;
  if not found then
    raise exception 'Document not found in this firm.';
  end if;

  if target.matter_id is not null then
    perform 1 from public.matters
    where id = target.matter_id and firm_id = _firm_id
    for share;
    if not found then
      raise exception 'Matter not found in this firm.';
    end if;
  end if;

  select * into v
  from public.document_versions
  where id = _version_id and firm_id = _firm_id and uploaded_by = auth.uid()
  for update;
  if not found or v.status <> 'uploading' then
    raise exception 'This document upload is no longer pending.';
  end if;
  if not public.can_access_document(v.document_id, _firm_id) then
    raise exception 'Document access is restricted.';
  end if;
  if _content_sha256 is null or _content_sha256 !~ '^[0-9a-f]{64} assert the intended
-- authenticated-only grants without widening any public endpoint.
revoke all on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) from public, anon;
grant execute on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) to authenticated;
revoke all on function public.issue_firm_invoice(uuid, uuid) from public, anon;
grant execute on function public.issue_firm_invoice(uuid, uuid) to authenticated;
revoke all on function public.record_invoice_payment(uuid, uuid, bigint, text, date, uuid) from public, anon;
grant execute on function public.record_invoice_payment(uuid, uuid, bigint, text, date, uuid) to authenticated;
revoke all on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) from public, anon;
grant execute on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) to authenticated;
revoke all on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) from public, anon;
revoke all on function public.record_document_version_checksum(uuid, uuid, text) from public, anon;
grant execute on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) to authenticated;
grant execute on function public.record_document_version_checksum(uuid, uuid, text) to authenticated;

comment on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) is
  'Creates a draft invoice atomically. Locks the linked matter FOR SHARE so matter-access changes cannot race invoice creation.';
comment on function public.issue_firm_invoice(uuid, uuid) is
  'Issues a draft invoice only after locking and authorising its linked matter; already-issued retries re-check access.';
comment on function public.record_invoice_payment(uuid, uuid, bigint, text, date, uuid) is
  'Atomic idempotent payment entry. Locks invoice then linked matter and enforces ethical-wall access before create or replay.';
comment on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) is
  'Records matter time while holding a shared lock on the matter against concurrent ethical-wall changes.';
comment on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) is
  'Adjourns a court event while holding a shared lock on the parent matter against concurrent ethical-wall changes.';
 then
    raise exception 'A valid SHA-256 checksum is required.';
  end if;
  if v.content_sha256 is not null and v.content_sha256 <> _content_sha256 then
    raise exception 'The checksum for this upload has already been recorded.';
  end if;

  update public.document_versions
  set content_sha256 = _content_sha256
  where id = _version_id and firm_id = _firm_id
    and uploaded_by = auth.uid() and status = 'uploading'
    and content_sha256 is null;
end;
$;

-- CREATE OR REPLACE preserves the existing function ACLs; assert the intended
-- authenticated-only grants without widening any public endpoint.
revoke all on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) from public, anon;
grant execute on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) to authenticated;
revoke all on function public.issue_firm_invoice(uuid, uuid) from public, anon;
grant execute on function public.issue_firm_invoice(uuid, uuid) to authenticated;
revoke all on function public.record_invoice_payment(uuid, uuid, bigint, text, date, uuid) from public, anon;
grant execute on function public.record_invoice_payment(uuid, uuid, bigint, text, date, uuid) to authenticated;
revoke all on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) from public, anon;
grant execute on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) to authenticated;
revoke all on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) from public, anon;
grant execute on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) to authenticated;

comment on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) is
  'Creates a draft invoice atomically. Locks the linked matter FOR SHARE so matter-access changes cannot race invoice creation.';
comment on function public.issue_firm_invoice(uuid, uuid) is
  'Issues a draft invoice only after locking and authorising its linked matter; already-issued retries re-check access.';
comment on function public.record_invoice_payment(uuid, uuid, bigint, text, date, uuid) is
  'Atomic idempotent payment entry. Locks invoice then linked matter and enforces ethical-wall access before create or replay.';
comment on function public.record_matter_time_entry(uuid, uuid, text, integer, date, boolean) is
  'Records matter time while holding a shared lock on the matter against concurrent ethical-wall changes.';
comment on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) is
  'Adjourns a court event while holding a shared lock on the parent matter against concurrent ethical-wall changes.';
