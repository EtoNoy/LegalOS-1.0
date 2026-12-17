create or replace function public.get_firm_analytics(
  _firm_id uuid,
  _from date,
  _to date
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_new_clients bigint;
  v_new_matters bigint;
  v_enquiries bigint;
  v_converted_enquiries bigint;
  v_active_matters bigint;
  v_closed_matters bigint;
  v_open_tasks bigint;
  v_overdue_tasks bigint;
  v_completed_tasks bigint;
  v_billable_minutes bigint;
  v_non_billable_minutes bigint;
  v_communications bigint;
  v_conversion_rate numeric;
  v_collected_by_currency jsonb;
  v_outstanding_by_currency jsonb;
  v_practice_areas jsonb;
  v_pipeline jsonb;
  v_communications_by_channel jsonb;
  v_monthly jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Only firm owners and solicitors can view analytics';
  end if;
  if _from is null or _to is null or _from > _to or (_to - _from) > 730 then
    raise exception 'Choose a valid reporting period of no more than 731 days';
  end if;

  select count(*) into v_new_clients
  from public.clients c
  where c.firm_id = _firm_id
    and c.created_at >= (_from::timestamp at time zone 'Australia/Sydney')
    and c.created_at < ((_to + 1)::timestamp at time zone 'Australia/Sydney');

  select count(*) into v_new_matters
  from public.matters m
  where m.firm_id = _firm_id
    and public.can_access_matter(m.id)
    and m.created_at >= (_from::timestamp at time zone 'Australia/Sydney')
    and m.created_at < ((_to + 1)::timestamp at time zone 'Australia/Sydney');

  select count(*) into v_enquiries
  from public.enquiries e
  where e.firm_id = _firm_id
    and e.created_at >= (_from::timestamp at time zone 'Australia/Sydney')
    and e.created_at < ((_to + 1)::timestamp at time zone 'Australia/Sydney');

  select count(*) into v_converted_enquiries
  from public.enquiries e
  join public.crm_pipeline_stages s
    on s.id = e.pipeline_stage_id
   and s.firm_id = _firm_id
   and s.stage_type = 'won'
  where e.firm_id = _firm_id
    and e.created_at >= (_from::timestamp at time zone 'Australia/Sydney')
    and e.created_at < ((_to + 1)::timestamp at time zone 'Australia/Sydney');

  v_conversion_rate := case when v_enquiries > 0
    then round((v_converted_enquiries::numeric / v_enquiries::numeric) * 100, 1)
    else 0 end;

  select count(*) into v_active_matters
  from public.matters m
  where m.firm_id = _firm_id
    and m.status <> 'closed'
    and public.can_access_matter(m.id);

  select count(*) into v_closed_matters
  from public.matters m
  where m.firm_id = _firm_id
    and m.status = 'closed'
    and public.can_access_matter(m.id);

  select count(*) into v_open_tasks
  from public.tasks t
  where t.firm_id = _firm_id
    and not t.completed
    and (t.matter_id is null or public.can_access_matter(t.matter_id));

  select count(*) into v_overdue_tasks
  from public.tasks t
  where t.firm_id = _firm_id
    and not t.completed
    and t.due_at < now()
    and (t.matter_id is null or public.can_access_matter(t.matter_id));

  select count(*) into v_completed_tasks
  from public.tasks t
  where t.firm_id = _firm_id
    and t.completed
    and t.completed_at >= (_from::timestamp at time zone 'Australia/Sydney')
    and t.completed_at < ((_to + 1)::timestamp at time zone 'Australia/Sydney')
    and (t.matter_id is null or public.can_access_matter(t.matter_id));

  select coalesce(sum(te.duration_minutes) filter (where te.billable), 0),
         coalesce(sum(te.duration_minutes) filter (where not te.billable), 0)
    into v_billable_minutes, v_non_billable_minutes
  from public.matter_time_entries te
  where te.firm_id = _firm_id
    and te.work_date between _from and _to
    and public.can_access_matter(te.matter_id);

  select count(*) into v_communications
  from public.communications c
  where c.firm_id = _firm_id
    and c.occurred_at >= (_from::timestamp at time zone 'Australia/Sydney')
    and c.occurred_at < ((_to + 1)::timestamp at time zone 'Australia/Sydney')
    and (c.matter_id is null or public.can_access_matter(c.matter_id));

  select coalesce(jsonb_agg(jsonb_build_object(
    'currency', totals.currency,
    'amountCents', totals.amount_cents
  ) order by totals.currency), '[]'::jsonb)
  into v_collected_by_currency
  from (
    select upper(coalesce(nullif(trim(i.currency), ''), 'AUD')) as currency,
           sum(p.amount_cents)::numeric as amount_cents
    from public.payments p
    join public.invoices i on i.id = p.invoice_id and i.firm_id = _firm_id
    where p.firm_id = _firm_id
      and p.paid_on between _from and _to
      and (i.matter_id is null or public.can_access_matter(i.matter_id))
    group by 1
  ) totals;

  select coalesce(jsonb_agg(jsonb_build_object(
    'currency', summary.currency,
    'invoiceCount', summary.outstanding_invoices,
    'amountCents', summary.outstanding_cents,
    'overdueInvoiceCount', summary.overdue_invoices,
    'overdueCents', summary.overdue_cents
  ) order by summary.currency), '[]'::jsonb)
  into v_outstanding_by_currency
  from public.get_firm_billing_summary_by_currency(_firm_id) summary;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', areas.name,
    'count', areas.matter_count
  ) order by areas.matter_count desc, areas.name), '[]'::jsonb)
  into v_practice_areas
  from (
    select coalesce(nullif(trim(m.practice_area), ''), 'Uncategorised') as name,
           count(*)::bigint as matter_count
    from public.matters m
    where m.firm_id = _firm_id
      and m.status <> 'closed'
      and public.can_access_matter(m.id)
    group by 1
  ) areas;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', stages.name,
    'stageType', stages.stage_type,
    'count', stages.enquiry_count
  ) order by stages.sort_order, stages.name), '[]'::jsonb)
  into v_pipeline
  from (
    select s.id, s.name, s.stage_type, s.sort_order, count(e.id)::bigint as enquiry_count
    from public.crm_pipeline_stages s
    left join public.enquiries e
      on e.pipeline_stage_id = s.id
     and e.firm_id = _firm_id
    where s.firm_id = _firm_id
    group by s.id, s.name, s.stage_type, s.sort_order
  ) stages;

  select coalesce(jsonb_agg(jsonb_build_object(
    'channel', channels.channel,
    'count', channels.record_count
  ) order by channels.record_count desc, channels.channel), '[]'::jsonb)
  into v_communications_by_channel
  from (
    select c.channel, count(*)::bigint as record_count
    from public.communications c
    where c.firm_id = _firm_id
      and c.occurred_at >= (_from::timestamp at time zone 'Australia/Sydney')
      and c.occurred_at < ((_to + 1)::timestamp at time zone 'Australia/Sydney')
      and (c.matter_id is null or public.can_access_matter(c.matter_id))
    group by c.channel
  ) channels;

  select coalesce(jsonb_agg(jsonb_build_object(
    'month', to_char(months.month_start, 'YYYY-MM'),
    'newClients', (
      select count(*) from public.clients c
      where c.firm_id = _firm_id
        and c.created_at >= (greatest(_from, months.month_start::date)::timestamp at time zone 'Australia/Sydney')
        and c.created_at < ((least(_to, (months.month_start + interval '1 month')::date - 1) + 1)::timestamp at time zone 'Australia/Sydney')
    ),
    'newMatters', (
      select count(*) from public.matters m
      where m.firm_id = _firm_id
        and public.can_access_matter(m.id)
        and m.created_at >= (greatest(_from, months.month_start::date)::timestamp at time zone 'Australia/Sydney')
        and m.created_at < ((least(_to, (months.month_start + interval '1 month')::date - 1) + 1)::timestamp at time zone 'Australia/Sydney')
    ),
    'newEnquiries', (
      select count(*) from public.enquiries e
      where e.firm_id = _firm_id
        and e.created_at >= (greatest(_from, months.month_start::date)::timestamp at time zone 'Australia/Sydney')
        and e.created_at < ((least(_to, (months.month_start + interval '1 month')::date - 1) + 1)::timestamp at time zone 'Australia/Sydney')
    ),
    'collectedByCurrency', (
      select coalesce(jsonb_agg(jsonb_build_object('currency', totals.currency, 'amountCents', totals.amount_cents) order by totals.currency), '[]'::jsonb)
      from (
        select upper(coalesce(nullif(trim(i.currency), ''), 'AUD')) as currency,
               sum(p.amount_cents)::numeric as amount_cents
        from public.payments p
        join public.invoices i on i.id = p.invoice_id and i.firm_id = _firm_id
        where p.firm_id = _firm_id
          and p.paid_on between greatest(_from, months.month_start::date)
                            and least(_to, (months.month_start + interval '1 month')::date - 1)
          and (i.matter_id is null or public.can_access_matter(i.matter_id))
        group by 1
      ) totals
    ),
    'billableMinutes', (
      select coalesce(sum(te.duration_minutes), 0)
      from public.matter_time_entries te
      where te.firm_id = _firm_id
        and te.billable
        and te.work_date between greatest(_from, months.month_start::date)
                             and least(_to, (months.month_start + interval '1 month')::date - 1)
        and public.can_access_matter(te.matter_id)
    ),
    'nonBillableMinutes', (
      select coalesce(sum(te.duration_minutes), 0)
      from public.matter_time_entries te
      where te.firm_id = _firm_id
        and not te.billable
        and te.work_date between greatest(_from, months.month_start::date)
                             and least(_to, (months.month_start + interval '1 month')::date - 1)
        and public.can_access_matter(te.matter_id)
    )
  ) order by months.month_start), '[]'::jsonb)
  into v_monthly
  from generate_series(
    date_trunc('month', _from::timestamp),
    date_trunc('month', _to::timestamp),
    interval '1 month'
  ) as months(month_start);

  return jsonb_build_object(
    'period', jsonb_build_object('from', _from, 'to', _to),
    'overview', jsonb_build_object(
      'newClients', v_new_clients,
      'newMatters', v_new_matters,
      'enquiries', v_enquiries,
      'convertedEnquiries', v_converted_enquiries,
      'conversionRate', v_conversion_rate,
      'activeMatters', v_active_matters,
      'closedMatters', v_closed_matters,
      'openTasks', v_open_tasks,
      'overdueTasks', v_overdue_tasks,
      'completedTasks', v_completed_tasks,
      'billableMinutes', v_billable_minutes,
      'nonBillableMinutes', v_non_billable_minutes,
      'communications', v_communications,
      'collectedByCurrency', v_collected_by_currency,
      'outstandingByCurrency', v_outstanding_by_currency,
      'communicationsByChannel', v_communications_by_channel
    ),
    'monthly', v_monthly,
    'practiceAreas', v_practice_areas,
    'pipeline', v_pipeline
  );
end;
$$;

revoke all on function public.get_firm_analytics(uuid, date, date) from public, anon;
grant execute on function public.get_firm_analytics(uuid, date, date) to authenticated;
comment on function public.get_firm_analytics(uuid, date, date) is
  'Returns firm analytics for owners and solicitors, applying matter ethical-wall visibility to matter, time, task, communication and invoice-derived data. Monetary values are grouped by currency without FX conversion.';
