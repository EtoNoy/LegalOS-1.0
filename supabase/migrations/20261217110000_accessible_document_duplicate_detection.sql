-- Find exact-content duplicates without disclosing documents behind ethical walls.
create or replace function public.find_accessible_document_duplicates(
  _firm_id uuid,
  _content_sha256 text,
  _exclude_document_id uuid default null
)
returns table (
  document_id uuid,
  document_name text,
  matter_id uuid,
  client_id uuid,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_firm_member(_firm_id) then
    raise exception 'Your firm membership is no longer active.';
  end if;
  if _content_sha256 is null or _content_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'A valid SHA-256 checksum is required.';
  end if;

  return query
  select d.id, d.name, d.matter_id, d.client_id, d.created_at
  from public.documents d
  where d.firm_id = _firm_id
    and d.id is distinct from _exclude_document_id
    and public.can_access_document(d.id, _firm_id)
    and exists (
      select 1
      from public.document_versions v
      where v.document_id = d.id
        and v.firm_id = _firm_id
        and v.status = 'available'
        and v.content_sha256 = _content_sha256
    )
  order by d.created_at desc, d.id
  limit 10;
end;
$$;

revoke all on function public.find_accessible_document_duplicates(uuid, text, uuid) from public, anon;
grant execute on function public.find_accessible_document_duplicates(uuid, text, uuid) to authenticated;

comment on function public.find_accessible_document_duplicates(uuid, text, uuid) is
  'Returns only exact-checksum document matches the caller can access; inaccessible ethical-wall records are omitted without counts or identifiers.';
