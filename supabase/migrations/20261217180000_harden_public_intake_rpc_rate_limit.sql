-- Harden the public intake RPCs and make the per-firm abuse limit concurrency-safe.
-- This migration is intentionally committed only; it must be reviewed and applied
-- to a non-production database before any production rollout.

alter function public.public_intake_firm(uuid)
  set search_path = pg_catalog, public, pg_temp;

alter function public.calendar_feed_events(text)
  set search_path = pg_catalog, public, pg_temp;

create or replace function public.submit_public_enquiry(
  _firm uuid, _name text, _email text, _phone text, _message text,
  _urgent boolean default false, _website text default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  _clean_name text := btrim(coalesce(_name, ''));
  _clean_email text := nullif(btrim(coalesce(_email, '')), '');
  _clean_phone text := nullif(btrim(coalesce(_phone, '')), '');
  _clean_message text := nullif(btrim(coalesce(_message, '')), '');
  _pipeline uuid;
  _stage uuid;
begin
  -- Hidden honeypot: real people leave this empty. Return success to bots.
  if coalesce(_website, '') <> '' then return true; end if;

  if char_length(_clean_name) < 2 or char_length(_clean_name) > 200 then
    raise exception 'Please enter your name.';
  end if;
  if _clean_email is null and _clean_phone is null then
    raise exception 'Please enter a phone number or an email so we can reach you.';
  end if;
  if _clean_email is not null and (char_length(_clean_email) > 254 or _clean_email !~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$') then
    raise exception 'Please enter a valid email address.';
  end if;
  if _clean_phone is not null and (char_length(_clean_phone) > 40 or _clean_phone !~ '^[0-9+()\\-\\s.]{6,40}$') then
    raise exception 'Please enter a valid phone number.';
  end if;
  if char_length(coalesce(_clean_message, '')) > 4000 then
    raise exception 'Please keep your message under 4000 characters.';
  end if;

  if not exists (
    select 1 from public.firms f
    where f.id = _firm and f.public_intake_enabled
  ) then
    raise exception 'This enquiry form is not available.';
  end if;

  -- Serialize submissions for this firm so concurrent requests cannot all
  -- pass the hourly count check before any of them inserts an enquiry.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(_firm::text, 0)
  );

  if (
    select count(*) from public.enquiries e
    where e.firm_id = _firm
      and e.lead_source = 'website'
      and e.created_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'We are receiving a lot of enquiries right now. Please phone the office instead.';
  end if;

  -- Same person submitting again within 10 minutes: accept quietly without
  -- creating a duplicate. The firm lock also makes this check race-safe.
  if exists (
    select 1 from public.enquiries e
    where e.firm_id = _firm
      and e.lead_source = 'website'
      and e.created_at > now() - interval '10 minutes'
      and (
        (_clean_email is not null and lower(e.email) = lower(_clean_email))
        or (_clean_phone is not null and e.phone = _clean_phone)
      )
  ) then
    return true;
  end if;

  select p.id into _pipeline
  from public.crm_pipelines p
  where p.firm_id = _firm and p.is_active
  order by p.is_default desc, p.name
  limit 1;

  if _pipeline is null then
    raise exception 'This enquiry form is not available.';
  end if;

  select s.id into _stage
  from public.crm_pipeline_stages s
  where s.firm_id = _firm
    and s.pipeline_id = _pipeline
    and s.is_entry_stage
  limit 1;

  if _stage is null then
    raise exception 'This enquiry form is not available.';
  end if;

  insert into public.enquiries (
    firm_id, name, email, phone, message, status, lead_source,
    urgency, pipeline_id, pipeline_stage_id
  )
  values (
    _firm, _clean_name, _clean_email, _clean_phone, _clean_message,
    'new', 'website', case when _urgent then 'urgent' else 'normal' end,
    _pipeline, _stage
  );

  return true;
end;
$$;

-- Preserve the intended public website-form access while keeping the RPC
-- callable only through the explicitly granted API roles.
revoke all on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) from public;
grant execute on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) to anon, authenticated;
