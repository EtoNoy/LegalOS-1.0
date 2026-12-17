-- Expose only the document filing defaults to active firm members.
-- The full firm settings register remains owner-only.
create or replace function public.get_firm_document_defaults(_firm uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required to view document filing defaults.' using errcode = '42501';
  end if;
  if not public.has_firm_role(_firm, array['owner','solicitor','staff']::public.firm_role[]) then
    raise exception 'An active firm membership is required to view document filing defaults.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'folderTemplate', coalesce(s.documents ->> 'folderTemplate', ''),
    'fileNamingConvention', coalesce(s.documents ->> 'fileNamingConvention', ''),
    'defaultDocumentCategory', coalesce(s.documents ->> 'defaultDocumentCategory', '')
  )
  into result
  from (select _firm as firm_id) requested
  left join public.firm_settings s on s.firm_id = requested.firm_id;

  return coalesce(result, jsonb_build_object(
    'folderTemplate', '',
    'fileNamingConvention', '',
    'defaultDocumentCategory', ''
  ));
end;
$$;

revoke all on function public.get_firm_document_defaults(uuid) from public, anon;
grant execute on function public.get_firm_document_defaults(uuid) to authenticated;

comment on function public.get_firm_document_defaults(uuid) is
  'Returns only safe document filing conventions to active firm members; the complete firm settings register remains owner-only.';
