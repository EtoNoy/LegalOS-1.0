-- Production hardening: narrow intentional public RPCs, cache auth identity in RLS,
-- remove duplicate policy/index work, and preserve existing firm/matter boundaries.

-- The folder seeder is trigger-only. It must never be callable as an API RPC.
alter function public.seed_firm_document_folders() set search_path = '';
revoke all on function public.seed_firm_document_folders() from public, anon, authenticated;

-- These three functions are intentionally public-facing: calendar subscriptions use
-- an opaque token, and the intake functions only expose explicitly enabled firm details
-- or accept a validated public enquiry. They do not need authenticated-role execution.
alter function public.calendar_feed_events(text) set search_path = '';
revoke all on function public.calendar_feed_events(text) from public, authenticated;
grant execute on function public.calendar_feed_events(text) to anon;
comment on function public.calendar_feed_events(text) is
  'Public calendar subscription endpoint. Requires a high-entropy, revocable token hash and filters restricted matters for the token owner.';

alter function public.public_intake_firm(uuid) set search_path = '';
revoke all on function public.public_intake_firm(uuid) from public, authenticated;
grant execute on function public.public_intake_firm(uuid) to anon;
comment on function public.public_intake_firm(uuid) is
  'Public intake lookup; returns only name and phone for firms that explicitly enable public intake.';

alter function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) set search_path = '';
revoke all on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) from public, authenticated;
grant execute on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) to anon;
comment on function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text) is
  'Public enquiry intake with validation, honeypot handling, duplicate suppression and per-firm volume limits.';

-- Cache auth.uid() once per statement instead of invoking it for every candidate row.
drop policy if exists "Users see their own feed links" on public.calendar_feed_tokens;
create policy "Users see their own feed links" on public.calendar_feed_tokens
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_firm_member(firm_id));

drop policy if exists "Firm members add enquiry notes" on public.crm_enquiry_notes;
create policy "Firm members add enquiry notes" on public.crm_enquiry_notes
  for insert to authenticated
  with check (public.is_firm_member(firm_id) and author_id = (select auth.uid()));

drop policy if exists "Firm members can create document versions" on public.document_versions;
create policy "Firm members can create document versions" on public.document_versions
  for insert to authenticated
  with check (
    public.is_firm_member(firm_id)
    and uploaded_by = (select auth.uid())
    and status = 'uploading'
    and exists (
      select 1 from public.documents d
      where d.id = document_versions.document_id
        and d.firm_id = document_versions.firm_id
    )
  );

drop policy if exists "Uploaders can finish document versions" on public.document_versions;
create policy "Uploaders can finish document versions" on public.document_versions
  for update to authenticated
  using (
    public.is_firm_member(firm_id)
    and uploaded_by = (select auth.uid())
    and status = 'uploading'
  )
  with check (
    public.is_firm_member(firm_id)
    and uploaded_by = (select auth.uid())
    and status in ('available', 'failed')
  );

drop policy if exists "Owners change other members" on public.firm_memberships;
create policy "Owners change other members" on public.firm_memberships
  for update to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and user_id <> (select auth.uid()))
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and user_id <> (select auth.uid()));

drop policy if exists "Owners remove other members" on public.firm_memberships;
create policy "Owners remove other members" on public.firm_memberships
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]) and user_id <> (select auth.uid()));

drop policy if exists "Read own memberships and firm roster" on public.firm_memberships;
create policy "Read own memberships and firm roster" on public.firm_memberships
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_firm_member(firm_id));

drop policy if exists "Matter access grants visible to firm members" on public.matter_access_grants;
create policy "Matter access grants visible to firm members" on public.matter_access_grants
  for select to authenticated
  using (
    public.is_firm_member(firm_id)
    and (
      public.has_firm_role(firm_id, array['owner']::public.firm_role[])
      or user_id = (select auth.uid())
      or public.can_access_matter(matter_id)
    )
  );

drop policy if exists "Members delete own or lawyers manage matter time" on public.matter_time_entries;
create policy "Members delete own or lawyers manage matter time" on public.matter_time_entries
  for delete to authenticated
  using (
    public.can_access_matter(matter_id)
    and (
      user_id = (select auth.uid())
      or public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    )
  );

drop policy if exists "Members record own matter time" on public.matter_time_entries;
create policy "Members record own matter time" on public.matter_time_entries
  for insert to authenticated
  with check (
    public.is_firm_member(firm_id)
    and user_id = (select auth.uid())
    and public.can_access_matter(matter_id)
  );

drop policy if exists "Members update own or lawyers manage matter time" on public.matter_time_entries;
create policy "Members update own or lawyers manage matter time" on public.matter_time_entries
  for update to authenticated
  using (
    public.can_access_matter(matter_id)
    and (
      user_id = (select auth.uid())
      or public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    )
  )
  with check (
    public.can_access_matter(matter_id)
    and (
      user_id = (select auth.uid())
      or public.has_firm_role(firm_id, array['owner','solicitor']::public.firm_role[])
    )
  );

drop policy if exists "Update own profile" on public.profiles;
create policy "Update own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Keep member SELECT access separate from owner write policies so SELECT does not
-- evaluate two overlapping permissive policies for every CRM pipeline row.
drop policy if exists "Firm owners manage CRM pipelines" on public.crm_pipelines;
create policy "Firm owners create CRM pipelines" on public.crm_pipelines
  for insert to authenticated
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));
create policy "Firm owners update CRM pipelines" on public.crm_pipelines
  for update to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));
create policy "Firm owners delete CRM pipelines" on public.crm_pipelines
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

drop policy if exists "Firm owners manage CRM pipeline stages" on public.crm_pipeline_stages;
create policy "Firm owners create CRM pipeline stages" on public.crm_pipeline_stages
  for insert to authenticated
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));
create policy "Firm owners update CRM pipeline stages" on public.crm_pipeline_stages
  for update to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]))
  with check (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));
create policy "Firm owners delete CRM pipeline stages" on public.crm_pipeline_stages
  for delete to authenticated
  using (public.has_firm_role(firm_id, array['owner']::public.firm_role[]));

-- Identical key order and sort direction; retain the established history index.
drop index if exists public.document_versions_firm_document_version_idx;
