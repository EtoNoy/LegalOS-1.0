-- Matter creation must not require the not-yet-inserted row to already be readable.
-- Keep read/update/delete ethical-wall checks, but give INSERT its own membership check.

drop policy if exists "Matter ethical wall" on public.matters;

create policy "Matter ethical wall select"
  on public.matters as restrictive for select to authenticated
  using (public.can_access_matter(id));

create policy "Matter ethical wall insert"
  on public.matters as restrictive for insert to authenticated
  with check (
    public.is_firm_member(firm_id)
    and (
      not is_restricted
      or public.has_firm_role(firm_id, array['owner']::public.firm_role[])
    )
  );

create policy "Matter ethical wall update"
  on public.matters as restrictive for update to authenticated
  using (public.can_access_matter(id))
  with check (
    public.is_firm_member(firm_id)
    and (
      not is_restricted
      or public.has_firm_role(firm_id, array['owner']::public.firm_role[])
      or exists (
        select 1
        from public.matter_access_grants g
        where g.matter_id = matters.id
          and g.firm_id = matters.firm_id
          and g.user_id = (select auth.uid())
      )
    )
  );

create policy "Matter ethical wall delete"
  on public.matters as restrictive for delete to authenticated
  using (public.can_access_matter(id));

-- Restriction changes must go through the owner-checked set_matter_access RPC.
-- Normal matter editing remains available for the fields used by the matter editor.
revoke update on public.matters from authenticated;
grant update (
  client_id,
  reference,
  title,
  practice_area,
  status,
  responsible_user_id,
  opened_on,
  court,
  charges,
  bail_status,
  legal_aid_status,
  legal_aid_reference,
  disclosure_status
) on public.matters to authenticated;

comment on column public.matters.is_restricted is
  'Only changed through the owner-checked set_matter_access RPC; direct authenticated updates are revoked.';
