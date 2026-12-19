-- One read snapshot for the whole export. Reuse the register's exact search,
-- folder traversal, quick views and keyset order without widening its page cap.
create function public.export_document_register(_firm_id uuid, _search text, _filters jsonb)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare
  page jsonb;
  cursor_at timestamptz;
  cursor_id uuid;
  expected integer;
  selected_ids uuid[] := '{}';
  report jsonb;
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Active firm membership required.' using errcode = '42501';
  end if;
  for batch in 1..10 loop
    page := public.document_register_page(_firm_id, _search, cursor_at, cursor_id, 100, _filters);
    if batch = 1 then
      expected := (page->>'total')::integer;
      if expected > 1000 then
        raise exception 'Refine the filters to at most 1,000 records.' using errcode = '54000';
      end if;
    end if;
    selected_ids := selected_ids || array(
      select (r->>'id')::uuid from jsonb_array_elements(page->'records') r
    );
    cursor_at := (page#>>'{nextCursor,createdAt}')::timestamptz;
    cursor_id := (page#>>'{nextCursor,id}')::uuid;
    exit when cursor_id is null;
  end loop;
  if cursor_id is not null or cardinality(selected_ids) is distinct from expected then
    raise exception 'Incomplete register export.';
  end if;

  -- Resolve labels under caller RLS even when a picker has loaded only its
  -- first page. Walk only ancestor chains of folders in this export.
  with recursive selected as (
    select d.id,d.name,d.description,d.tags,d.category,d.status,d.created_at,d.file_size,
      d.folder_id,c.name client_name,m.title matter_title,m.reference matter_reference
    from public.documents d
    left join public.matters m on m.id=d.matter_id and m.firm_id=_firm_id
    left join public.clients c on c.id=coalesce(d.client_id,m.client_id) and c.firm_id=_firm_id
    where d.firm_id=_firm_id and d.id=any(selected_ids)
  ), paths as (
    select f.id leaf,f.parent_id,f.name::text label,array[f.id] visited
    from public.document_folders f
    where f.firm_id=_firm_id and f.id in (select folder_id from selected)
    union all
    select p.leaf,f.parent_id,f.name || ' / ' || p.label,p.visited || f.id
    from paths p join public.document_folders f on f.id=p.parent_id and f.firm_id=_firm_id
    where not f.id=any(p.visited) and cardinality(p.visited)<64
  )
  select coalesce(jsonb_agg((to_jsonb(s)-'folder_id') || jsonb_build_object('folder',p.label)
    order by s.created_at desc,s.id desc),'[]'::jsonb)
  into report from selected s left join paths p on p.leaf=s.folder_id and p.parent_id is null
  where s.folder_id is null or p.leaf is not null;

  if jsonb_array_length(report) <> expected then
    raise exception 'Incomplete register or folder hierarchy.';
  end if;
  if octet_length(report::text) > 4194304 then
    raise exception 'Export exceeds 4 MiB. Refine the filters.' using errcode = '54000';
  end if;
  return report;
end;
$$;
revoke all on function public.export_document_register(uuid,text,jsonb) from public,anon;
grant execute on function public.export_document_register(uuid,text,jsonb) to authenticated;
