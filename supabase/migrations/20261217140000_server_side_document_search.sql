-- Centralise Document Centre search in PostgreSQL so related-record matches
-- are not silently truncated by separate 1,000-row client/matter/folder lookups.
-- This function is SECURITY INVOKER: table RLS remains in force, and the
-- explicit can_access_document predicate preserves matter ethical walls.
create or replace function public.search_firm_documents(
  _firm_id uuid,
  _search text default '',
  _offset integer default 0,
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
  if _offset is null or _offset < 0 or _offset > 10000000 then
    raise exception 'Invalid document search offset.';
  end if;
  if _limit is null or _limit < 1 or _limit > 100 then
    raise exception 'Invalid document search page size.';
  end if;

  -- Treat %, _ and backslash as literal user input, not LIKE wildcards.
  search_pattern := '%' || replace(replace(replace(search_term, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';

  with matched as (
    select d.*
    from public.documents d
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
          select 1 from public.matters m
          where m.id = d.matter_id and m.firm_id = _firm_id
            and (m.title ilike search_pattern escape E'\\'
              or coalesce(m.reference, '') ilike search_pattern escape E'\\')
        )
        or exists (
          select 1 from public.document_folders f
          where f.id = d.folder_id and f.firm_id = _firm_id
            and f.name ilike search_pattern escape E'\\'
        )
      )
  ),
  counted as (
    select count(*)::bigint as total from matched
  ),
  page as (
    select matched.*
    from matched
    order by created_at desc, id desc
    offset _offset
    limit _limit
  )
  select counted.total,
    coalesce((select jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id desc) from page), '[]'::jsonb)
  into total_count, page_records
  from counted;

  return jsonb_build_object('records', page_records, 'total', total_count);
end;
$$;

revoke all on function public.search_firm_documents(uuid, text, integer, integer) from public, anon;
grant execute on function public.search_firm_documents(uuid, text, integer, integer) to authenticated;

comment on function public.search_firm_documents(uuid, text, integer, integer) is
  'Firm-scoped, ethical-wall-aware document metadata search with server-side related-record matching and stable pagination. Does not search file contents.';
