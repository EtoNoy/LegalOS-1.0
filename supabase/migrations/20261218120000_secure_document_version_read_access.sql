-- Restore the Document Centre's required read capability without weakening
-- firm or matter ethical walls. Earlier policies accidentally allowed a broad
-- firm-member SELECT policy to OR with the ethical-wall policy, and the table
-- had no SELECT grant despite the server functions reading version rows.
--
-- Version creation/finalisation remains RPC-only. Do not grant direct writes.

drop policy if exists "Document version ethical wall" on public.document_versions;
drop policy if exists "Firm members can read document versions" on public.document_versions;
drop policy if exists "Firm members can create document versions" on public.document_versions;
drop policy if exists "Uploaders can finish document versions" on public.document_versions;

create policy "Members can read accessible document versions"
on public.document_versions
for select
to authenticated
using (public.can_access_document(document_id, firm_id));

create policy "Members can create accessible pending document versions"
on public.document_versions
for insert
to authenticated
with check (
  public.is_firm_member(firm_id)
  and uploaded_by = (select auth.uid())
  and status = 'uploading'
  and public.can_access_document(document_id, firm_id)
  and exists (
    select 1
    from public.documents d
    where d.id = document_versions.document_id
      and d.firm_id = document_versions.firm_id
  )
);

create policy "Uploaders can finish accessible pending document versions"
on public.document_versions
for update
to authenticated
using (
  public.is_firm_member(firm_id)
  and uploaded_by = (select auth.uid())
  and status = 'uploading'
  and public.can_access_document(document_id, firm_id)
)
with check (
  public.is_firm_member(firm_id)
  and uploaded_by = (select auth.uid())
  and status in ('available', 'failed')
  and public.can_access_document(document_id, firm_id)
);

revoke insert, update, delete on table public.document_versions from anon, authenticated;
grant select on table public.document_versions to authenticated;

comment on policy "Members can read accessible document versions" on public.document_versions is
  'Allows authenticated active firm members to read document versions only when can_access_document confirms matter-level access; restricted matters remain hidden behind ethical walls.';
comment on policy "Members can create accessible pending document versions" on public.document_versions is
  'Defence-in-depth policy for pending version creation. Application writes remain RPC-only; direct table INSERT is not granted.';
comment on policy "Uploaders can finish accessible pending document versions" on public.document_versions is
  'Defence-in-depth policy for uploader-owned pending transitions. Application writes remain RPC-only; direct table UPDATE is not granted.';
