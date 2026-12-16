-- Replace a scheduled court date in one transaction.
-- The original record is retained as adjourned; the replacement is inserted
-- before the transaction commits, so the application cannot leave a half-finished adjournment.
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
)
returns uuid
language plpgsql
security definer
set search_path = public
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
  if not public.can_access_matter(previous_event.matter_id) then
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

revoke execute on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) from public, anon;
grant execute on function public.adjourn_matter_event(uuid, uuid, text, text, timestamptz, timestamptz, text, text, text) to authenticated;

