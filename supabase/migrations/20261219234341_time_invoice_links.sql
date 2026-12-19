-- Preserve the billed minutes and rate even when a work log is later corrected.
-- Only this transaction can allocate time. Source IDs are never reused by the workflow.
create table public.time_invoice_links (
  time_id uuid primary key,
  firm_id uuid not null,
  matter_id uuid not null,
  invoice_id uuid not null,
  position integer not null check (position between 0 and 99),
  source_updated_at timestamptz not null,
  minutes integer not null check (minutes between 1 and 1440),
  hourly_cents bigint not null check (hourly_cents between 1 and 100000000),
  created_at timestamptz not null default now(),
  unique(invoice_id,position),
  foreign key (invoice_id,firm_id) references public.invoices(id,firm_id) on delete cascade,
  foreign key (matter_id,firm_id) references public.matters(id,firm_id) on delete cascade
);
create index time_invoice_links_matter_idx on public.time_invoice_links(firm_id,matter_id);
alter table public.time_invoice_links enable row level security;
revoke all on public.time_invoice_links from public, anon, authenticated;
grant select on public.time_invoice_links to authenticated;
grant select on public.time_invoice_links to service_role;
create policy "Lawyers read accessible time allocations" on public.time_invoice_links
for select to authenticated using (
 public.has_firm_role(firm_id,array['owner','solicitor']::public.firm_role[])
 and public.can_access_matter(matter_id)
 and exists (select 1 from public.invoices i where i.id=time_invoice_links.invoice_id
 and i.firm_id=time_invoice_links.firm_id and i.matter_id=time_invoice_links.matter_id)
);

create function public.draft_time_invoice(_firm uuid,_matter uuid,_client uuid,_issued date,
 _currency text,_tax numeric,_lines jsonb,_notes text)
returns text language plpgsql security definer set search_path=''
as $$
declare
  line jsonb;
  items jsonb := '[]'::jsonb;
  source public.matter_time_entries%rowtype;
  draft uuid;
  invoice_number text;
  rate bigint;
  pos integer := 0;
  locked integer;
begin
  if auth.uid() is null or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true then
    raise exception 'Billing access required.' using errcode='42501';
  end if;
  if _issued is null or not isfinite(_issued) or _client is null or _lines is null
     or jsonb_typeof(_lines) <> 'array' or jsonb_array_length(_lines) not between 1 and 100 then
    raise exception 'Choose 1 to 100 time entries and a client.';
  end if;
  -- No existing invoice lock required. Lock the matter then time rows in stable order.
  perform 1 from public.matters m where m.id=_matter and m.firm_id=_firm and m.client_id=_client for share;
  if not found or public.can_access_matter(_matter) is not true then
    raise exception 'Matter unavailable or restricted.' using errcode='42501';
  end if;
  perform 1 from public.matter_time_entries t where t.firm_id=_firm and t.matter_id=_matter
    and t.id in (select (value->>'id')::uuid from jsonb_array_elements(_lines)) order by t.id for update;
  get diagnostics locked = row_count;
  if locked <> jsonb_array_length(_lines) then raise exception 'Choose distinct time entries belonging to this matter.'; end if;
  for line in select value from jsonb_array_elements(_lines) loop
    select * into source from public.matter_time_entries t where t.id=(line->>'id')::uuid
      and t.firm_id=_firm and t.matter_id=_matter and t.billable and t.work_date<=_issued
      and t.updated_at=(line->>'updated')::timestamptz;
    if not found or exists(select 1 from public.time_invoice_links l where l.time_id=source.id) then
      raise exception 'Time changed, unavailable or already linked.';
    end if;
    if coalesce(line->>'rate','') !~ '^[1-9][0-9]{0,8}$' or (line->>'rate')::bigint>100000000 then
      raise exception 'Invalid hourly rate.';
    end if;
    rate := (line->>'rate')::bigint;
    items := items || jsonb_build_array(jsonb_build_object('description',line->>'description',
      'quantity',1,'unitPriceCents',round(source.duration_minutes::numeric*rate/60)));
  end loop;
  draft := public.create_firm_invoice(_firm,_matter,_client,_issued,null,_notes,items,gen_random_uuid());
  select i.number into invoice_number from public.invoices i where i.id=draft and i.firm_id=_firm
    and i.matter_id=_matter and i.client_id=_client and i.status='draft'
    and i.currency=_currency and i.tax_rate=_tax and i.subtotal_cents>0;
  if not found then raise exception 'Check currency, tax settings and nonzero fees.'; end if;
  for line in select value from jsonb_array_elements(_lines) loop
    insert into public.time_invoice_links(time_id,firm_id,matter_id,invoice_id,position,source_updated_at,minutes,hourly_cents)
    select t.id,_firm,_matter,draft,pos,t.updated_at,t.duration_minutes,(line->>'rate')::bigint
    from public.matter_time_entries t where t.id=(line->>'id')::uuid and t.firm_id=_firm and t.matter_id=_matter;
    pos := pos+1;
  end loop;
  return invoice_number;
end;
$$;
revoke all on function public.draft_time_invoice(uuid,uuid,uuid,date,text,numeric,jsonb,text) from public,anon,authenticated;
grant execute on function public.draft_time_invoice(uuid,uuid,uuid,date,text,numeric,jsonb,text) to authenticated;
