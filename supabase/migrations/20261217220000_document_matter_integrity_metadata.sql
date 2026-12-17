-- Include the matter relationship facts required by Document Centre record checks
-- in each already-authorised document page. This avoids downloading the entire
-- matter directory solely to calculate missing-client/orphaned-matter states.
-- SECURITY INVOKER and the explicit document-access predicate preserve RLS and
-- matter ethical walls; inaccessible matter data is never returned.

create or replace function public.search_firm_documents(
  _firm_id uuid,
  _search text default '',
  _before_created_at timestamptz default null,
  _before_id uuid default null,
  _limit integer default 100
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  search_term text := btrim(coalesce(_search, ''));
  search_pattern text;
  total_count bigint;
  page_records jsonb;
  next_cursor jsonb := null;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;
  if not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if length(search_term) > 100 then
    raise exception 'Search term is too long.';
  end if;
  if (_before_created_at is null) <> (_before_id is null) then
    raise exception 'Both document search cursor values must be supplied together.';
  end if;
  if _limit is null or _limit < 1 or _limit > 100 then
    raise exception 'Invalid document search page size.';
  end if;

  search_pattern := '%' || replace(replace(replace(search_term, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';

  with matched as (
    select
      d.*,
      m.client_id as matter_client_id,
      (m.id is not null) as matter_exists
    from public.documents d
    left join public.matters m
      on m.id = d.matter_id
      and m.firm_id = d.firm_id
    where d.firm_id = _firm_id
      and public.can_access_document(d.id, d.firm_id)
      and (
        search_term = ''
        or d.id::text = search_term
        or d.name ilike search_pattern escape E'\\'
        or coalesce(d.description, '') ilike search_pattern escape E'\\'
        or coalesce(d.category, '') ilike search_pattern escape E'\\'
        or exists (
          select 1 from unnest(coalesce(d.tags, array[]::text[])) tag
          where tag ilike search_pattern escape E'\\'
        )
        or exists (
          select 1 from public.clients c
          where c.id = d.client_id and c.firm_id = _firm_id
            and c.name ilike search_pattern escape E'\\'
        )
        or exists (
          select 1 from public.matters searchable_matter
          where searchable_matter.id = d.matter_id and searchable_matter.firm_id = _firm_id
            and (searchable_matter.title ilike search_pattern escape E'\\'
              or coalesce(searchable_matter.reference, '') ilike search_pattern escape E'\\')
        )
        or exists (
          select 1 from public.document_folders f
          where f.id = d.folder_id and f.firm_id = _firm_id
            and f.name ilike search_pattern escape E'\\'
        )
      )
  ),
  counted as (select count(*)::bigint as total from matched),
  page as (
    select matched.*
    from matched
    where _before_created_at is null
      or (matched.created_at, matched.id) < (_before_created_at, _before_id)
    order by matched.created_at desc, matched.id desc
    limit _limit + 1
  )
  select counted.total,
    coalesce((select jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id desc) from page), '[]'::jsonb)
  into total_count, page_records
  from counted;

  if jsonb_array_length(page_records) > _limit then
    next_cursor := jsonb_build_object(
      'createdAt', page_records -> (_limit - 1) -> 'created_at',
      'id', page_records -> (_limit - 1) -> 'id'
    );
    select coalesce(jsonb_agg(item order by ordinal), '[]'::jsonb)
    into page_records
    from jsonb_array_elements(page_records) with ordinality as rows(item, ordinal)
    where ordinal <= _limit;
  end if;

  return jsonb_build_object(
    'matterIntegrityMetadataAvailable', true,
    'records', page_records,
    'total', total_count,
    'nextCursor', next_cursor
  );
end;
$$;

comment on function public.search_firm_documents(uuid, text, timestamptz, uuid, integer) is
  'Firm-scoped, ethical-wall-aware document metadata search with stable keyset pagination and matter relationship metadata for record checks. SECURITY INVOKER; does not search file contents.';
