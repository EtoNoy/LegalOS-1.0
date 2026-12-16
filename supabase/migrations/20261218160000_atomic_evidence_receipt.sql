-- Create an evidence record and its first receipt event in one transaction.
-- This prevents a newly registered exhibit from appearing to have no custody history
-- merely because the second client request failed.
create or replace function public.create_matter_evidence_with_receipt(
  _firm_id uuid,
  _matter_id uuid,
  _title text,
  _exhibit_reference text,
  _evidence_type text,
  _source_name text,
  _source_reference text,
  _obtained_on date,
  _document_id uuid,
  _description text
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  new_evidence_id uuid;
  linked_document_matter uuid;
begin
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;

  if _matter_id is null or not exists (
    select 1 from public.matters m
    where m.id = _matter_id and m.firm_id = _firm_id
      and public.can_access_matter(m.id)
  ) then
    raise exception 'Matter not found or access is restricted.';
  end if;

  if _title is null or char_length(btrim(_title)) not between 1 and 200 then
    raise exception 'Evidence description must be between 1 and 200 characters.';
  end if;
  if _exhibit_reference is not null and char_length(_exhibit_reference) > 100 then
    raise exception 'Exhibit reference is too long.';
  end if;
  if _source_name is not null and char_length(_source_name) > 200 then
    raise exception 'Source name is too long.';
  end if;
  if _source_reference is not null and char_length(_source_reference) > 200 then
    raise exception 'Source reference is too long.';
  end if;
  if _description is not null and char_length(_description) > 4000 then
    raise exception 'Evidence notes are too long.';
  end if;
  if _evidence_type not in ('document','photograph','video','audio','physical','digital','forensic','other') then
    raise exception 'Invalid evidence type.';
  end if;

  if _document_id is not null then
    select d.matter_id into linked_document_matter
    from public.documents d
    where d.id = _document_id and d.firm_id = _firm_id;
    if not found then
      raise exception 'The linked document is unavailable or access is restricted.';
    end if;
    if linked_document_matter is not null and linked_document_matter <> _matter_id then
      raise exception 'The linked document belongs to a different matter.';
    end if;
  end if;

  insert into public.matter_evidence_items (
    firm_id, matter_id, title, exhibit_reference, evidence_type,
    source_name, source_reference, obtained_on, document_id, description
  ) values (
    _firm_id, _matter_id, btrim(_title), nullif(btrim(_exhibit_reference), ''),
    _evidence_type, nullif(btrim(_source_name), ''), nullif(btrim(_source_reference), ''),
    _obtained_on, _document_id, nullif(btrim(_description), '')
  )
  returning id into new_evidence_id;

  insert into public.matter_evidence_custody_events (
    firm_id, matter_id, evidence_id, event_type, occurred_at, notes
  ) values (
    _firm_id, _matter_id, new_evidence_id, 'received',
    coalesce(_obtained_on::timestamptz, now()),
    'Initial receipt recorded when the evidence item was registered.'
  );

  return new_evidence_id;
end;
$$;

revoke all on function public.create_matter_evidence_with_receipt(uuid, uuid, text, text, text, text, text, date, uuid, text) from public, anon;
grant execute on function public.create_matter_evidence_with_receipt(uuid, uuid, text, text, text, text, text, date, uuid, text) to authenticated;
comment on function public.create_matter_evidence_with_receipt(uuid, uuid, text, text, text, text, text, date, uuid, text) is
  'Atomically creates a matter evidence item and its initial receipt event after validating firm membership, matter access and linked document scope.';
