-- Durable, firm-scoped enquiry-to-client relationship and atomic conversion.
alter table public.enquiries
  add column if not exists client_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.enquiries'::regclass
      and conname = 'enquiries_client_id_firm_id_fkey'
  ) then
    alter table public.enquiries
      add constraint enquiries_client_id_firm_id_fkey
      foreign key (client_id, firm_id)
      references public.clients(id, firm_id)
      on delete set null (client_id);
  end if;
end $$;

create index if not exists enquiries_firm_client_idx
  on public.enquiries (firm_id, client_id)
  where client_id is not null;

-- Recover historical links only where the marker identifies exactly one client.
with legacy_links as (
  select e.id, (array_agg(distinct c.client_id))[1] as client_id, count(distinct c.client_id) as client_count
  from public.enquiries e
  join public.communications c
    on c.firm_id = e.firm_id
   and c.client_id is not null
   and c.subject = 'Converted from enquiry'
   and position(('[enquiry:' || e.id::text || ']') in coalesce(c.body, '')) > 0
  group by e.id
)
update public.enquiries e
set client_id = legacy_links.client_id
from legacy_links
where e.id = legacy_links.id
  and legacy_links.client_count = 1
  and e.client_id is null;

create or replace function public.convert_enquiry_to_client(
  _firm_id uuid,
  _enquiry_id uuid,
  _client_mode text,
  _client_id uuid default null,
  _client_name text default null,
  _client_email text default null,
  _client_phone text default null,
  _client_type text default null,
  _matter_title text default null,
  _matter_practice_area text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  enquiry_row public.enquiries%rowtype;
  target_client_id uuid;
  target_matter_id uuid := null;
  won_stage_id uuid;
  received_label text;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  select * into enquiry_row
  from public.enquiries
  where id = _enquiry_id and firm_id = _firm_id
  for update;

  if not found then raise exception 'Enquiry not found in this firm.'; end if;

  if enquiry_row.client_id is not null then
    return jsonb_build_object(
      'clientId', enquiry_row.client_id,
      'matterId', null,
      'alreadyLinked', true
    );
  end if;

  if enquiry_row.status = 'declined' then
    raise exception 'Reopen this declined enquiry before converting it.';
  end if;
  if enquiry_row.status = 'converted' then
    raise exception 'This enquiry is already marked converted without a durable client link. Review its previous conversion before retrying.';
  end if;
  if _client_mode is null or _client_mode not in ('create', 'link') then
    raise exception 'Choose whether to create a client or link an existing client.';
  end if;

  if length(coalesce(_matter_title, '')) > 200 or length(coalesce(_matter_practice_area, '')) > 120 then
    raise exception 'Matter details exceed the permitted length.';
  end if;

  if nullif(btrim(_matter_title), '') is not null
     and not public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[]) then
    raise exception 'Only firm owners and solicitors can open matters.';
  end if;

  if _client_mode = 'create' then
    if nullif(btrim(_client_name), '') is null
       or length(btrim(_client_name)) > 200
       or _client_type is null
       or _client_type not in ('individual', 'business')
       or length(coalesce(_client_email, '')) > 254
       or length(coalesce(_client_phone, '')) > 50
       or (nullif(btrim(_client_email), '') is not null
         and (btrim(_client_email) not like '%@%.%' or btrim(_client_email) like '% %'))) then
      raise exception 'The new client details are invalid.';
    end if;
    insert into public.clients (
      firm_id, name, email, phone, client_type, status, created_by
    ) values (
      _firm_id, btrim(_client_name), nullif(btrim(_client_email), ''),
      nullif(btrim(_client_phone), ''), _client_type, 'active', auth.uid()
    ) returning id into target_client_id;
  else
    if _client_id is null then raise exception 'Choose an existing client.'; end if;
    select id into target_client_id
    from public.clients
    where id = _client_id and firm_id = _firm_id;
    if target_client_id is null then
      raise exception 'Client not found in this firm.';
    end if;
  end if;

  received_label := to_char(enquiry_row.created_at at time zone 'Australia/Sydney', 'DD Mon YYYY');
  insert into public.communications (
    firm_id, client_id, channel, direction, subject, body, occurred_at
  ) values (
    _firm_id, target_client_id, 'internal_note', 'internal',
    'Converted from enquiry',
    'Enquiry from ' || enquiry_row.name || ' received ' || received_label
      || case when enquiry_row.practice_area is not null then ' (' || enquiry_row.practice_area || ')' else '' end
      || case when enquiry_row.message is not null then E'\n\n' || enquiry_row.message else '' end
      || E'\n\n[enquiry:' || _enquiry_id::text || ']',
    now()
  );

  if nullif(btrim(_matter_title), '') is not null then
    insert into public.matters (
      firm_id, client_id, title, practice_area, status,
      responsible_user_id, opened_on, created_by
    ) values (
      _firm_id, target_client_id, btrim(_matter_title),
      nullif(btrim(_matter_practice_area), ''), 'new',
      auth.uid(), current_date, auth.uid()
    ) returning id into target_matter_id;
  end if;

  select id into won_stage_id
  from public.crm_pipeline_stages
  where firm_id = _firm_id
    and pipeline_id = enquiry_row.pipeline_id
    and stage_type = 'won'
  order by sort_order
  limit 1;

  update public.enquiries
  set client_id = target_client_id,
      status = 'converted',
      pipeline_stage_id = coalesce(won_stage_id, pipeline_stage_id)
  where id = _enquiry_id and firm_id = _firm_id;

  return jsonb_build_object(
    'clientId', target_client_id,
    'matterId', target_matter_id,
    'alreadyLinked', false
  );
end;
$$;

revoke execute on function public.convert_enquiry_to_client(uuid, uuid, text, uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.convert_enquiry_to_client(uuid, uuid, text, uuid, text, text, text, text, text, text) to authenticated;

comment on column public.enquiries.client_id is 'Durable client relationship created or selected during atomic enquiry conversion.';
comment on function public.convert_enquiry_to_client(uuid, uuid, text, uuid, text, text, text, text, text, text)
  is 'Atomically converts a firm enquiry to a client, optionally opening a matter, with enquiry-row locking for idempotent retries.';
) then
      raise exception 'The new client details are invalid.';
    end if;
    insert into public.clients (
      firm_id, name, email, phone, client_type, status, created_by
    ) values (
      _firm_id, btrim(_client_name), nullif(btrim(_client_email), ''),
      nullif(btrim(_client_phone), ''), _client_type, 'active', auth.uid()
    ) returning id into target_client_id;
  else
    if _client_id is null then raise exception 'Choose an existing client.'; end if;
    select id into target_client_id
    from public.clients
    where id = _client_id and firm_id = _firm_id;
    if target_client_id is null then
      raise exception 'Client not found in this firm.';
    end if;
  end if;

  received_label := to_char(enquiry_row.created_at at time zone 'Australia/Sydney', 'DD Mon YYYY');
  insert into public.communications (
    firm_id, client_id, channel, direction, subject, body, occurred_at
  ) values (
    _firm_id, target_client_id, 'internal_note', 'internal',
    'Converted from enquiry',
    'Enquiry from ' || enquiry_row.name || ' received ' || received_label
      || case when enquiry_row.practice_area is not null then ' (' || enquiry_row.practice_area || ')' else '' end
      || case when enquiry_row.message is not null then E'\n\n' || enquiry_row.message else '' end
      || E'\n\n[enquiry:' || _enquiry_id::text || ']',
    now()
  );

  if nullif(btrim(_matter_title), '') is not null then
    insert into public.matters (
      firm_id, client_id, title, practice_area, status,
      responsible_user_id, opened_on, created_by
    ) values (
      _firm_id, target_client_id, btrim(_matter_title),
      nullif(btrim(_matter_practice_area), ''), 'new',
      auth.uid(), current_date, auth.uid()
    ) returning id into target_matter_id;
  end if;

  select id into won_stage_id
  from public.crm_pipeline_stages
  where firm_id = _firm_id
    and pipeline_id = enquiry_row.pipeline_id
    and stage_type = 'won'
  order by sort_order
  limit 1;

  update public.enquiries
  set client_id = target_client_id,
      status = 'converted',
      pipeline_stage_id = coalesce(won_stage_id, pipeline_stage_id)
  where id = _enquiry_id and firm_id = _firm_id;

  return jsonb_build_object(
    'clientId', target_client_id,
    'matterId', target_matter_id,
    'alreadyLinked', false
  );
end;
$$;

revoke execute on function public.convert_enquiry_to_client(uuid, uuid, text, uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.convert_enquiry_to_client(uuid, uuid, text, uuid, text, text, text, text, text, text) to authenticated;

comment on column public.enquiries.client_id is 'Durable client relationship created or selected during atomic enquiry conversion.';
comment on function public.convert_enquiry_to_client(uuid, uuid, text, uuid, text, text, text, text, text, text)
  is 'Atomically converts a firm enquiry to a client, optionally opening a matter, with enquiry-row locking for idempotent retries.';
