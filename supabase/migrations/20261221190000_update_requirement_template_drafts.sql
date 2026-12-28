-- Allow an owner to revise an unpublished draft without changing any published version.
create or replace function public.update_firm_requirement_template_draft(
  _firm_id uuid, _template_id uuid, _version integer, _items jsonb
) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  perform 1 from public.firm_memberships fm
    where fm.firm_id = _firm_id and fm.user_id = auth.uid()
      and fm.role = 'owner' and fm.status = 'active'
    for share;
  if not found then
    raise exception 'Only active firm owners can edit requirement template drafts.' using errcode = '42501';
  end if;
  perform 1 from public.firm_requirement_templates t
    where t.id = _template_id and t.firm_id = _firm_id and t.status = 'active'
    for update;
  if not found then
    raise exception 'The active firm template could not be found.' using errcode = '23503';
  end if;
  update public.firm_requirement_template_versions
    set items = _items
    where firm_id = _firm_id and template_id = _template_id
      and version = _version and status = 'draft';
  if not found then
    raise exception 'The requested template draft was not found or is already published.' using errcode = '23503';
  end if;
  return _version;
end;
$$;
revoke all on function public.update_firm_requirement_template_draft(uuid,uuid,integer,jsonb) from public, anon;
grant execute on function public.update_firm_requirement_template_draft(uuid,uuid,integer,jsonb) to authenticated;
comment on function public.update_firm_requirement_template_draft(uuid,uuid,integer,jsonb) is
  'Updates only an unpublished firm-owned requirement template draft. Published versions are immutable.';
