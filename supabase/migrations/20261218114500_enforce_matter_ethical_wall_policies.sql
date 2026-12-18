-- Correct permissive-policy composition across matter-scoped records.
-- PostgreSQL combines permissive policies with OR. A generic firm-member or
-- role policy therefore bypasses a separate ethical-wall policy unless every
-- policy for that command includes the matter-access predicate.
--
-- This migration replaces broad policies with command-specific policies that
-- preserve the existing firm roles while consistently enforcing ethical walls.

-- Communications may be firm-wide (matter_id NULL) or matter-bound.
drop policy if exists "Matter communication ethical wall" on public.communications;
drop policy if exists "Members read" on public.communications;
drop policy if exists "Members create" on public.communications;
drop policy if exists "Members update" on public.communications;
drop policy if exists "Owners delete" on public.communications;
create policy "Members read accessible communications" on public.communications
  for select to authenticated
  using (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members create accessible communications" on public.communications
  for insert to authenticated
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members update accessible communications" on public.communications
  for update to authenticated
  using (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)))
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Owners delete accessible communications" on public.communications
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and (matter_id is null or public.can_access_matter(matter_id)));

-- Document activity is read-only through the client API.
drop policy if exists "Document activity ethical wall" on public.document_activity;
drop policy if exists "Firm members can read document activity" on public.document_activity;
create policy "Members can read accessible document activity" on public.document_activity
  for select to authenticated
  using (public.can_access_document(document_id, firm_id));

-- Matter folders must not reveal restricted matter names or folder structures.
drop policy if exists "Matter folder ethical wall" on public.document_folders;
drop policy if exists "Firm members can read document folders" on public.document_folders;
drop policy if exists "Firm members can create document folders" on public.document_folders;
drop policy if exists "Firm members can update document folders" on public.document_folders;
drop policy if exists "Firm members can delete document folders" on public.document_folders;
create policy "Members can read accessible document folders" on public.document_folders
  for select to authenticated
  using (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members can create accessible document folders" on public.document_folders
  for insert to authenticated
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members can update accessible document folders" on public.document_folders
  for update to authenticated
  using (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)))
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members can delete accessible document folders" on public.document_folders
  for delete to authenticated
  using (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));

-- Documents use the central document predicate for every read and mutation.
drop policy if exists "Document ethical wall" on public.documents;
drop policy if exists "Members read" on public.documents;
drop policy if exists "Members create" on public.documents;
drop policy if exists "Members update" on public.documents;
drop policy if exists "Owners delete" on public.documents;
create policy "Members can read accessible documents" on public.documents
  for select to authenticated
  using (public.can_access_document(id, firm_id));
create policy "Members can create accessible documents" on public.documents
  for insert to authenticated
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members can update accessible documents" on public.documents
  for update to authenticated
  using (public.can_access_document(id, firm_id))
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Owners can delete accessible documents" on public.documents
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and public.can_access_document(id, firm_id));

-- Billing policies must combine lawyer role and matter access in the same policy.
drop policy if exists "Matter invoice ethical wall" on public.invoices;
drop policy if exists "Lawyers read" on public.invoices;
drop policy if exists "Lawyers create" on public.invoices;
drop policy if exists "Lawyers update" on public.invoices;
drop policy if exists "Owners delete" on public.invoices;
create policy "Lawyers read accessible invoices" on public.invoices
  for select to authenticated
  using (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and (matter_id is null or public.can_access_matter(matter_id))
  );
create policy "Lawyers create accessible invoices" on public.invoices
  for insert to authenticated
  with check (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and (matter_id is null or public.can_access_matter(matter_id))
  );
create policy "Lawyers update accessible invoices" on public.invoices
  for update to authenticated
  using (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and (matter_id is null or public.can_access_matter(matter_id))
  )
  with check (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and (matter_id is null or public.can_access_matter(matter_id))
  );
create policy "Owners delete accessible invoices" on public.invoices
  for delete to authenticated
  using (
    public.has_firm_role(firm_id, array['owner']::public.firm_role[])
    and (matter_id is null or public.can_access_matter(matter_id))
  );

-- Disclosure register: preserve member create/read/update and lawyer deletion,
-- but require access to the linked matter for each operation.
drop policy if exists "Matter disclosure ethical wall" on public.matter_disclosure_items;
drop policy if exists "Matter disclosure members create" on public.matter_disclosure_items;
drop policy if exists "Matter disclosure members read" on public.matter_disclosure_items;
drop policy if exists "Matter disclosure members update" on public.matter_disclosure_items;
drop policy if exists "Matter disclosure lawyers delete" on public.matter_disclosure_items;
create policy "Members read accessible disclosure items" on public.matter_disclosure_items
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members create accessible disclosure items" on public.matter_disclosure_items
  for insert to authenticated with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members update accessible disclosure items" on public.matter_disclosure_items
  for update to authenticated
  using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id))
  with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Lawyers delete accessible disclosure items" on public.matter_disclosure_items
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]) and public.can_access_matter(matter_id));

-- Court dates and matter events.
drop policy if exists "Matter event ethical wall" on public.matter_events;
drop policy if exists "Members read" on public.matter_events;
drop policy if exists "Members create" on public.matter_events;
drop policy if exists "Members update" on public.matter_events;
drop policy if exists "Lawyers delete" on public.matter_events;
create policy "Members read accessible matter events" on public.matter_events
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members create accessible matter events" on public.matter_events
  for insert to authenticated with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members update accessible matter events" on public.matter_events
  for update to authenticated
  using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id))
  with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Lawyers delete accessible matter events" on public.matter_events
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]) and public.can_access_matter(matter_id));

-- Evidence custody events are append-only from the client and matter-scoped.
drop policy if exists "Evidence custody ethical wall" on public.matter_evidence_custody_events;
drop policy if exists "Evidence custody members create" on public.matter_evidence_custody_events;
drop policy if exists "Evidence custody members read" on public.matter_evidence_custody_events;
create policy "Members read accessible evidence custody events" on public.matter_evidence_custody_events
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members create accessible evidence custody events" on public.matter_evidence_custody_events
  for insert to authenticated with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));

-- Evidence register.
drop policy if exists "Evidence ethical wall" on public.matter_evidence_items;
drop policy if exists "Evidence members create" on public.matter_evidence_items;
drop policy if exists "Evidence members read" on public.matter_evidence_items;
drop policy if exists "Evidence members update" on public.matter_evidence_items;
drop policy if exists "Evidence lawyers delete" on public.matter_evidence_items;
create policy "Members read accessible evidence items" on public.matter_evidence_items
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members create accessible evidence items" on public.matter_evidence_items
  for insert to authenticated with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members update accessible evidence items" on public.matter_evidence_items
  for update to authenticated
  using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id))
  with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Lawyers delete accessible evidence items" on public.matter_evidence_items
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]) and public.can_access_matter(matter_id));

-- Matter parties and related people.
drop policy if exists "Matter party ethical wall" on public.matter_parties;
drop policy if exists "Members read" on public.matter_parties;
drop policy if exists "Members create" on public.matter_parties;
drop policy if exists "Members update" on public.matter_parties;
drop policy if exists "Lawyers delete" on public.matter_parties;
create policy "Members read accessible matter parties" on public.matter_parties
  for select to authenticated using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members create accessible matter parties" on public.matter_parties
  for insert to authenticated with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Members update accessible matter parties" on public.matter_parties
  for update to authenticated
  using (public.is_firm_member(firm_id) and public.can_access_matter(matter_id))
  with check (public.is_firm_member(firm_id) and public.can_access_matter(matter_id));
create policy "Lawyers delete accessible matter parties" on public.matter_parties
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[]) and public.can_access_matter(matter_id));

-- Matters: eliminate firm-wide read and role-only update policies that OR
-- around the matter access rules. A solicitor may create ordinary matters;
-- only an owner may create a matter already marked restricted.
drop policy if exists "Matter ethical wall select" on public.matters;
drop policy if exists "Members read" on public.matters;
drop policy if exists "Lawyers create" on public.matters;
drop policy if exists "Matter ethical wall insert" on public.matters;
drop policy if exists "Lawyers update" on public.matters;
drop policy if exists "Matter ethical wall update" on public.matters;
drop policy if exists "Matter ethical wall delete" on public.matters;
drop policy if exists "Owners delete" on public.matters;
create policy "Members read accessible matters" on public.matters
  for select to authenticated using (public.can_access_matter(id));
create policy "Lawyers create ordinary matters" on public.matters
  for insert to authenticated
  with check (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and (not is_restricted or public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  );
create policy "Lawyers update accessible matters" on public.matters
  for update to authenticated
  using (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and public.can_access_matter(id)
  )
  with check (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and public.can_access_matter(id)
  );
create policy "Owners delete accessible matters" on public.matters
  for delete to authenticated
  using (
    public.has_firm_role(firm_id, array['owner']::public.firm_role[])
    and public.can_access_matter(id)
  );

-- Payments are read-only through direct table access; require both lawyer role
-- and matter access to the parent invoice in the same permissive policy.
drop policy if exists "Matter payment ethical wall" on public.payments;
drop policy if exists "Lawyers read" on public.payments;
create policy "Lawyers read accessible payments" on public.payments
  for select to authenticated
  using (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and exists (
      select 1 from public.invoices i
      where i.id = payments.invoice_id and i.firm_id = payments.firm_id
        and (i.matter_id is null or public.can_access_matter(i.matter_id))
    )
  );

-- Tasks can be firm-wide or matter-bound. Preserve existing role semantics.
drop policy if exists "Matter task ethical wall" on public.tasks;
drop policy if exists "Members read" on public.tasks;
drop policy if exists "Members create" on public.tasks;
drop policy if exists "Members update" on public.tasks;
drop policy if exists "Owners and solicitors delete" on public.tasks;
create policy "Members read accessible tasks" on public.tasks
  for select to authenticated
  using (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members create accessible tasks" on public.tasks
  for insert to authenticated
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Members update accessible tasks" on public.tasks
  for update to authenticated
  using (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)))
  with check (public.is_firm_member(firm_id) and (matter_id is null or public.can_access_matter(matter_id)));
create policy "Lawyers delete accessible tasks" on public.tasks
  for delete to authenticated
  using (
    public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    and (matter_id is null or public.can_access_matter(matter_id))
  );
