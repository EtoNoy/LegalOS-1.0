-- Counts describe the caller's entire accessible library, while total and
-- records use the active filters. Existing global search keeps its own RPC.
create function public.document_register_page(
  _firm_id uuid,
  _search text default '',
  _before_created_at timestamptz default null,
  _before_id uuid default null,
  _limit integer default 100,
  _filters jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  search_term text := btrim(coalesce(_search, ''));
  search_pattern text;
  total_count bigint;
  page_records jsonb;
  next_cursor jsonb := null;
  library_counts jsonb;
  view_name text := coalesce(_filters->>'quickView','all');
  scope_name text := coalesce(_filters->>'filingScope','all');
  days text := coalesce(_filters->>'days','all');
  folder uuid := nullif(_filters->>'folderId','')::uuid;
  matter uuid := nullif(_filters->>'matterId','')::uuid;
  client text := coalesce(_filters->>'clientId','all');
  category_name text := nullif(_filters->>'category','all');
  category_group text := nullif(_filters->>'categoryGroup','All documents');
  required_status text := nullif(_filters->>'status','all');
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


  if _filters is null or jsonb_typeof(_filters) <> 'object'
    or octet_length(_filters::text) > 4096
    or view_name not in ('all','review','final','archived','uncategorised','no-matter',
                         'needs-filing','unfiled','missing-client','orphaned-matter','no-file')
    or scope_name not in ('all','client','matter','unlinked')
    or days not in ('all','7','30','90') then
    raise exception 'Invalid register filters.' using errcode = '22023';
  end if;

  -- UNION also terminates in the presence of a malformed folder cycle.
  with recursive subtree(id) as (
    select f.id from public.document_folders f
    where f.firm_id = _firm_id and f.id = folder
    union
    select f.id from public.document_folders f join subtree s on s.id = f.parent_id
    where f.firm_id = _firm_id
  ), accessible as materialized (
    select d.id, d.created_at, d.status, d.client_id, d.matter_id, d.folder_id, d.category,
      m.client_id as matter_client_id, m.id is not null as matter_exists,
      d.current_version_id is null as no_file,
      nullif(btrim(d.category),'') is null as uncategorised,
      d.matter_id is not null and m.id is null as orphaned,
      m.id is not null and m.client_id is null as missing_client,
      (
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
      ) as search_match
    from public.documents d
    left join public.matters m on m.id = d.matter_id and m.firm_id = d.firm_id
    -- Document RLS enforces can_access_document for every row. Explicitly
    -- recheck the matter boundary on linked records.
    where d.firm_id = _firm_id and (d.matter_id is null or public.can_access_document(d.id,d.firm_id))
  ), matched as materialized (
    select a.id, a.created_at, a.matter_client_id, a.matter_exists from accessible a
    where a.search_match
      and (folder is null or a.folder_id in (select id from subtree))
      and (matter is null or a.matter_id = matter)
      and (client = 'all' or (client = 'unassigned' and a.client_id is null)
           or coalesce(a.client_id,a.matter_client_id)::text = client)
      and (category_name is null or a.category = category_name)
      and (category_group is null or lower(replace(coalesce(nullif(btrim(a.category),''),'Uncategorised'),'_',' ')) = lower(replace(category_group,'_',' ')))
      and (required_status is null or a.status = required_status)
      and (days = 'all' or a.created_at between now() - nullif(days,'all')::int * interval '24 hours' and now())
      and case scope_name
        when 'matter' then a.matter_id is not null
        when 'client' then a.client_id is not null and a.matter_id is null
        when 'unlinked' then a.matter_id is null
        else true end
      and case view_name
        when 'all' then true
        when 'review' then a.status in ('draft','received')
        when 'unfiled' then a.folder_id is null
        when 'no-file' then a.no_file
        when 'uncategorised' then a.uncategorised
        when 'no-matter' then a.matter_id is null
        when 'needs-filing' then a.matter_id is null or a.uncategorised
        when 'orphaned-matter' then a.orphaned
        when 'missing-client' then a.missing_client
        else a.status = view_name end
  ), limited as (
    select * from matched
    where _before_created_at is null or (created_at,id) < (_before_created_at,_before_id)
    order by created_at desc,id desc limit _limit + 1
  ), page as (
    select d.*, l.matter_client_id, l.matter_exists
    from limited l join public.documents d on d.id=l.id and d.firm_id=_firm_id
  )
  select (select count(*) from matched),
    coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc,p.id desc) from page p),'[]'::jsonb),
    case when _before_created_at is null then (
      select jsonb_build_object(
        'categories', (
          select case when count(*) <= 500 then coalesce(jsonb_object_agg(label,n),'{}'::jsonb) end
          from (select coalesce(nullif(btrim(category),''),'Uncategorised') label,count(*) n
                from accessible group by 1 limit 501) grouped_categories
        ),
        'folders', (
          select case when count(*) <= 2000 then coalesce(jsonb_object_agg(folder_id,n),'{}'::jsonb) end
          from (select folder_id,count(*) n from accessible
                where folder_id is not null group by folder_id limit 2001) grouped_folders
        ),
        'all',count(*),
        'recent',count(*) filter (where created_at between now() - interval '720 hours' and now()),
        'review',count(*) filter (where status in ('draft','received')),
        'final',count(*) filter (where status='final'),
        'archived',count(*) filter (where status='archived'),
        'noMatter',count(*) filter (where matter_id is null),
        'unfiled',count(*) filter (where folder_id is null),
        'needsFiling',count(*) filter (where matter_id is null or uncategorised),
        'uncategorised',count(*) filter (where uncategorised),
        'missingClient',count(*) filter (where missing_client),
        'orphanedMatter',count(*) filter (where orphaned),
        'noFile',count(*) filter (where no_file)
      ) from accessible
    ) end
  into total_count,page_records,library_counts;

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
    'libraryCounts', library_counts,
    'total', total_count,
    'nextCursor', next_cursor
  );
end;
$$;

revoke all on function public.document_register_page(uuid,text,timestamptz,uuid,integer,jsonb) from public,anon;
grant execute on function public.document_register_page(uuid,text,timestamptz,uuid,integer,jsonb) to authenticated;
