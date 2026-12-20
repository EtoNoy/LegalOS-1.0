# LegalOS Priority 1 — Security Review

Review branch: `main`
Latest reviewed change: paginated document histories, expanded filing metadata audit and restricted historical storage-path exposure (`3ab906e`)

## Change made in this review

The first implementation created a client-side middleware (`attachFirmSession`) that reads the Supabase browser session and forwards its access token as a Bearer header. However, none of the seven server functions in `src/lib/legalos/firm.functions.ts` used that middleware. The server authentication middleware requires that exact header, so authenticated workspace calls would fail with an unauthorised response.

All seven functions now run `attachFirmSession` before `requireSupabaseAuth`. This connects the existing browser session to the server-side token verification step.

## What the current implementation contains

- Supabase email/password registration, sign-in and password reset screens.
- A protected authenticated route group.
- Server-side token verification using Supabase `getClaims`.
- Firm, profile and membership tables.
- Owner, solicitor and staff roles.
- Firm-scoped RLS policies for clients, matters, enquiries, documents, invoices, payments, communications and tasks.
- Firm onboarding and owner membership management functions.
- Audit-event storage and database triggers.

## CRM work added on this branch

- A live client directory with create, edit, search and status filtering.
- A client profile view showing contact details and linked matters.
- A client activity timeline backed by the existing `communications` table, including internal firm notes, emails, calls and meetings.
- Follow-up tasks backed by the existing `tasks` table and linked to a matter belonging to the selected client.
- Create matters directly from a client profile, with a reference, practice area, status and responsible active firm owner/solicitor.
- Update matter status and manage assigned tasks against the matter; task assignees must be active firm members.
- Operate a Document Centre with private object storage, immutable versions, resumable uploads, signed previews/downloads, upload recovery, activity records, client-calculated SHA-256 fingerprints and ethical-wall-filtered duplicate candidates. OCR, searchable file contents, malware scanning and server-side checksum verification are not implemented.
- Create draft invoices against matters, calculate firm-wide outstanding balances and show payment history. Payment entry goes through an owner/solicitor-authorised database RPC that locks the invoice, rejects overpayments and inserts the payment plus invoice status update in one transaction. The newer overload accepts a firm-scoped idempotency key; a unique index and transaction-scoped advisory lock make repeated identical submissions return the original payment rather than creating a duplicate. Reusing a key with different details is rejected. Actual invoice delivery, card processing, bank reconciliation and accounting integrations are not implemented.
- Client profile document queries are restricted to the selected client’s matters; member assignment options are based on active firm memberships.
- Matter creation and updates check the owner/solicitor role server-side; all records remain subject to the existing Supabase RLS policies.
- Internal notes are visible to authorised members of the firm; they are not a separate solicitor-only or privileged-note permission tier.

## Important verification limits

This review is based on source inspection. It has not established that the SQL migrations have successfully run against the external Supabase project, that the live database has the expected policies, or that the app builds and passes tests. Do not enter real client or matter information until those checks have been completed. The CRM, matter-management and billing additions are covered by the repository's automated test, production-build and TypeScript-check workflow. The atomic payment migrations (including `20261217130000_invoice_payment_idempotency.sql`), document storage migrations and court-date reliability migrations have not yet been applied to the external Supabase project or tested there. The earlier direct-write payment path is closed by revoking authenticated INSERT/UPDATE/DELETE on `payments`; the RPC is intended to be the sole application write path after the migration is applied. Payment rows are immutable through ordinary authenticated table access; a reversal/correction workflow still needs a deliberate design.

## Remaining checks before Priority 1 can be called complete

1. Run the migrations against a non-production/test Supabase project first, then verify the live schema and RLS policies.
2. Run automated cross-tenant tests with two firms and users assigned different roles.
3. Verify suspended and revoked memberships immediately lose access to every firm-owned table.
4. Verify staff cannot read invoices or payments and cannot create or edit matters.
5. Verify the owner cannot alter their own membership or bypass role controls.
6. Verify the audit trigger works for INSERT, UPDATE and DELETE on every audited table, and that ordinary members cannot modify audit events.
7. Run the TypeScript build, lint and existing Vitest suite.
8. Verify email confirmation, password reset, refresh, sign-out and expired-session flows in the actual preview.

## Security posture

The RLS design is the correct architectural direction, but source code alone is not proof of tenant isolation. Database execution, adversarial RLS tests and runtime verification are still required before production use.


## Document storage implementation and remaining verification

The repository now contains a private `legal-documents` bucket migration, firm/document/version-scoped object paths, immutable `document_versions`, uploader-bound pending writes, available-version-only reads, signed download links, upload finalisation/failure routines, document activity logging, and resumable large-file upload support in the application. Initial document metadata and its first pending version are created atomically. Matter ethical-wall checks are applied when a document is filed against a restricted matter.

Version SHA-256 fingerprints are calculated by the uploading client and can be falsified by a modified client; the UI labels them accordingly. Duplicate detection only compares recorded digests, returns accessible matches behind ethical walls and is advisory. Older versions without digests are not included. These are committed code and migration definitions, not proof that the connected Supabase project has applied them or that storage is configured correctly in the deployed environment. Do not store real client files until the migrations and bucket configuration have been applied and verified against the actual project, including adversarial tests for cross-firm access, restricted matters, pending/failed uploads, signed-link expiry, and cleanup.

Known operational gaps include malware scanning, OCR and full-text extraction, independent server-side checksum verification, retention/legal-hold controls, storage quotas, Australian data-residency confirmation, and automated cleanup/reconciliation of expired resumable uploads. MIME and extension validation is a metadata allowlist, not malware detection or proof of file contents.

## Priority 2 — Operational interface changes
- CRM and task CSV exports are generated in the browser from the already-loaded, firm-scoped records; they do not send records to a third-party service.
- CSV cells are quoted and values beginning with spreadsheet formula characters are prefixed to reduce formula-injection risk when opened in spreadsheet software.
- CRM export respects the current search and status filters; task export respects current search, completion, assignment and due-date filters.
- Enquiry age is calculated from its recorded creation timestamp. The 48-hour indicator is a follow-up prompt, not a legal deadline or an automated notification.
- Enquiry status changes continue through the authenticated server function and existing firm-scoped update policy.
- No automatic enquiry-to-client conversion has been added. The current schema does not establish a confirmed durable enquiry-to-client foreign-key relationship or atomic conversion function; a two-write client-create/status-update flow could leave inconsistent records if one write failed.


## Priority 3 — Client integrity and modal focus
- The shared modal previously re-ran its focus-management effect whenever an inline `onClose` callback changed identity. On every form state update, cleanup restored focus to the opener, interrupting the active text input. The effect now installs once per modal instance and reads the latest close callback through a ref; focus is restored only when the modal actually unmounts.
- Client activity creation now verifies the client belongs to the active firm and validates that any selected matter belongs to that exact client and firm before inserting the communication. This prevents cross-client matter associations within the same firm.


## Priority 4 — Matter activity visibility
- The matter workspace now derives a read-only recent-activity feed from the existing firm-scoped communications, tasks, document metadata, invoices and payments returned for the selected client.
- Events are limited to the selected client's matter records and sorted newest-first. The feed is a convenience view, not a new audit log; task dates use due dates, while communication entries use their recorded occurrence timestamps.
- Payment recording now uses one database RPC transaction. The RPC locks the invoice before reading the payment total, so concurrent calls serialise and a later call must re-check the reduced outstanding balance. The migration still needs to be applied and verified against the actual Supabase project.


## Migration check (scratch database)

The earlier migrations, including `20261215200000_matter_events_and_defence_fields.sql`, were applied in order to a throwaway PostgreSQL 16 database with minimal stand-ins for Supabase's `auth` and `storage` schemas and roles, and they ran without errors. The later atomic invoice payment migration has not yet been included in that scratch-database run. Against that database, `matter_events` was exercised as real roles: another firm's owner could not read or insert, staff could read and add dates but not delete, the end-before-start check fired, a restricted matter hid its dates from staff without a grant, and audit rows were written. This is not a substitute for running the migrations and adversarial tests on the real Supabase project (see the checks above).


## Calendar feed

`20261215210000_calendar_feed.sql` adds `calendar_feed_tokens` and three functions. The feed URL contains a random 256-bit-style secret (two UUIDs, 64 hex characters); only its SHA-256 hash is stored, so a database leak does not reveal working links, and the link can never be shown again after creation. `calendar_feed_events` is SECURITY DEFINER and callable by `anon` (the public route uses the publishable key, never a service-role key). It returns only scheduled events for the token owner's firm, and nothing if the link is revoked or the membership is no longer active. Restricted matters appear only for owners and users with an access grant. Notes, charges and outcomes are not returned. Tested on a scratch database for bad tokens, revoked and regenerated tokens, suspended members, ethical walls and direct table access by `anon`. Residual risk: anyone holding the link can read the dates it exposes (date, time, court, client name, matter reference) until it is turned off, and there is no rate limiting on guesses beyond the secret's size.


## Public enquiry form and matter people

`20261215220000_matter_parties_and_public_enquiries.sql` adds `matter_parties` (same firm RLS, ethical wall and audit pattern as other matter records) and `firms.public_intake_enabled` (default off; only owners can change it through the existing firms update policy). `submit_public_enquiry` is SECURITY DEFINER and callable by `anon`; it never exposes data (it returns only true), validates every field, silently ignores a filled honeypot, refuses when the owner has not enabled the form, caps website enquiries at 20 per firm per hour and quietly accepts repeats from the same email or phone within 10 minutes. `public_intake_firm` returns only the firm name and phone, and only when enabled. Verified on a scratch database for the disabled and enabled states, bad input, the rate limit, staff being unable to switch it on, and `anon` having no direct table access. Residual risks: the 20 per hour cap can be used to fill the quota (a denial of service on the form, not a data leak); `/api/enquiry` allows any origin by design so a website can post to it; the form text asks visitors not to include sensitive details but cannot enforce it. Consider adding a captcha if abuse appears.


## Server-side Document Centre search — 16 December 2026

The document page now uses the `search_firm_documents` SECURITY INVOKER RPC. It checks the authenticated caller and active firm membership, scopes all records to the supplied firm, and applies `can_access_document` before matching or returning a document. The search includes document metadata, tags, related client names, matter titles/references and folder names. It removes the former 1,000-row related-record lookup cap and calculates the page total and records from one matched set. LIKE wildcard characters are escaped so user input is treated literally.

This improves metadata-search completeness; it is not OCR or file-content search. The migration `20261217140000_server_side_document_search.sql` is committed but has not been applied or verified against the external Supabase project. The SQL function has not yet been exercised against the live Supabase runtime or an adversarial two-firm/ethical-wall database test.


## Document search and pagination indexes — 16 December 2026

The metadata search RPC uses SECURITY INVOKER and checks active membership, firm scope and `can_access_document` for every candidate. The accompanying trigram indexes accelerate substring matches for document, client, matter and folder metadata; composite indexes support deterministic firm-scoped document and folder page ordering. These indexes are defined in forward-only migrations and are not evidence of live database state. The migrations have not been verified as applied to the connected Supabase project, and representative query plans have not yet been measured on production-scale data.


## Document history pagination — 16 December 2026

Version history and document activity endpoints now return bounded 50-row pages with exact totals and private, no-store response headers. The Document Centre can explicitly load older history rather than silently stopping at 100 entries. Activity pages use deterministic timestamp/ID ordering and a matching composite index. Access continues through the authenticated Supabase client and RLS, including the restrictive document ethical-wall policy. The supporting activity index migration is committed but not verified as applied to the connected Supabase project.


## Filing metadata audit completeness — 16 December 2026

The existing document details trigger omitted description and tag updates even though both are editable and searchable filing metadata. Migration `20261217180000_audit_document_description_and_tag_changes.sql` extends the trigger to record those field names in the append-only activity stream without copying the actual description or tag contents into audit metadata. The migration is committed only; live application is unverified.


## Historical document access and audit metadata — 16 December 2026

Version history now exposes storage object paths to the browser only for an uploading version owned by the current user, where the path is required to resume that upload. Available historical versions and other users' pending versions do not receive their storage path from the version-history endpoint; preview and download continue through authenticated server functions and Storage RLS. The document list still contains the current logical document's existing storage-path metadata, so this is a reduction in historical path exposure, not a claim that all object keys are hidden from clients.

Document description and tag edits are now included in the document activity audit by field name only. Their values are not copied into audit event details. These changes are defined in forward-only migrations and are not proof of live Supabase schema state.


## Atomic enquiry conversion and durable client links — 16 December 2026

The enquiry conversion path now uses a firm-scoped `enquiries.client_id` foreign key and the `convert_enquiry_to_client` SECURITY DEFINER RPC. The function requires an authenticated active firm member, locks the enquiry row before checking its state, verifies that a linked client belongs to the same firm, and checks owner/solicitor authority before opening an optional matter. Creating or linking the client, recording the source enquiry as an internal note, opening the matter, and marking the enquiry converted happen in one database transaction. Row locking makes concurrent retries idempotent.

The application also rejects attempts to create a new enquiry already marked converted or to change an unconverted enquiry to converted through the ordinary edit endpoint. The conversion action is the only application workflow that establishes the client relationship and converted state. The CRM now exposes a direct link from a converted enquiry to its client.

Migration `20261217190000_atomic_enquiry_conversion.sql` is committed but has not been applied or verified against the connected Supabase project. Before production use, apply it to a non-production database and test concurrent retries, cross-firm client IDs, staff attempts to open matters, transaction rollback, and legacy ambiguous conversion notes. Existing converted enquiries without an unambiguous historical note remain unlinked and require manual review; the migration deliberately does not guess their client.


## Matter time recording — 16 December 2026

The new `matter_time_entries` table is firm- and matter-scoped with a composite matter/firm foreign key, bounded descriptions and durations, chronological indexes, updated-at and firm-lock triggers, and audit events. RLS requires active firm membership and `can_access_matter` for reads; members can create entries only as themselves; members can update/delete their own entries, while owners and solicitors can manage firm entries. The SECURITY DEFINER recording RPC independently validates the caller, firm membership, matter existence, ethical-wall access, description, duration and Australia/Sydney work date. The history RPC is SECURITY INVOKER and remains subject to table RLS.

Migration `20261217200000_matter_time_entries.sql` is committed but has not been applied or verified against the connected Supabase project. Time capture does not yet include rates, invoice allocation, payroll, or trust accounting. The time-entry-specific audit trigger records duration, date, billable state and a description-changed flag without duplicating the description text. Review audit retention and access controls before production use.


Matter time-entry safeguards were tightened: a database trigger rejects future-dated entries even when a caller bypasses the application RPC, and the time-entry audit trigger now records duration, date, billable state and whether the description changed without duplicating the description text into the audit log.

## Conflict-search completeness — 16 December 2026

The conflict-search server function now requests exact counts for clients, enquiries, matters, communications and matter parties. It returns up to 100 records per category and fails the entire search if any category has more than 100 matches. It does not display a truncated subset as though it were a complete result. The response remains firm-scoped, uses the authenticated Supabase client, and is marked `private, no-store`. This reduces silent truncation risk; it does not replace a lawyer's full conflict assessment or guarantee that every spelling, alias or relationship has been identified.


## Matter time correction and payment consistency — 16 December 2026

Matter time entries can now be corrected or removed from the matter workspace. The authenticated server functions scope each operation to the firm, matter and entry ID; the database's existing RLS policies remain the authority for own-entry and owner/solicitor permissions, including matter ethical-wall access. The existing database audit trigger records inserts, corrections and removals without copying the time description into the audit snapshot. A successful correction or deletion therefore remains visible in the matter audit history.

The matter workspace previously used a legacy payment path that inserted into `payments` directly and updated the invoice in a separate request. This bypassed the newer atomic payment RPC and could fail after direct payment writes were revoked, or leave partial state if the second request failed. It now uses the same six-argument `record_invoice_payment` RPC as the Billing workspace, including a stable idempotency key across retries. The UI maps its card option to the database's `card_external` value. The RPC remains the transaction boundary for invoice locking, balance validation, payment insertion and invoice status update.

The changes rely on the existing `20261217200000_matter_time_entries.sql` and `20261217130000_invoice_payment_idempotency.sql` definitions, plus the new `20261217210000_matter_time_entry_corrections.sql` migration for the SECURITY INVOKER correction/removal RPCs. All are committed in the repository, but application to the connected Supabase project remains unverified. Confirm all three migrations and test the relevant RLS policies before using these workflows with real client records.


The correction and removal operations use SECURITY INVOKER database functions, not a service-role client or SECURITY DEFINER bypass. Their UPDATE/DELETE statements remain subject to the existing matter-time RLS policies, so own-entry and owner/solicitor rules plus ethical-wall checks continue to apply. The forward migration `20261217210000_matter_time_entry_corrections.sql` defines these functions; it is committed but not verified against the connected Supabase project.


## Matter-related contact details

The matter people register now supports optional email and phone details in addition to a person's name, role and relationship/context notes. Those details are surfaced in the client profile's Related Information section and included in conflict searches. Matter people remain linked to a specific matter rather than becoming unscoped client-level records; this preserves the existing matter ethical-wall boundary. Owners and solicitors can edit or remove these records, while creation follows the existing matter-party member policy. The forward-only migration `20261219110000_matter_party_contact_details.sql` adds the contact columns and length constraints. This migration is committed but has not been verified as applied to the connected Supabase project.

## Live Supabase review — 17 December 2026 (read-only)

The connected project `lxrairlqtdyfdoasuytw` is `ACTIVE_HEALTHY`. Its applied migration history was read directly and currently ends at `20261216125548_user_preferences`. Repository migrations dated 17 December—including the payment-overload revocation, structured invoice creation, document metadata/cleanup hardening, billing ethical-wall protections, and analytics—are **not applied** to this project. Do not infer that their protections are active in production merely because they are present on GitHub.

A live catalogue query confirmed that all inspected public-schema tables have RLS enabled. The security advisor currently reports three intentionally public SECURITY DEFINER endpoints (calendar feed, public intake firm lookup, and public enquiry submission), 27 authenticated-callable SECURITY DEFINER functions, and leaked-password protection disabled. The three anonymous endpoints are intentional product features; the 27 authenticated-callable functions are not automatically vulnerabilities because many are authorization-aware RPCs or RLS helpers. Their caller checks, firm scoping, matter ethical-wall checks, and grants must be assessed individually. Do not blanket-revoke their execution.

The live catalogue also confirmed that both payment RPC overloads remain executable by `authenticated`: the six-argument idempotent overload and the legacy five-argument non-idempotent overload. The repository already contains `20261217113400_revoke_legacy_non_idempotent_payment_rpc.sql`, and its unit test verifies the intended revocation, but this migration is pending on the connected project. Until it is safely applied and verified, the legacy RPC remains callable at the database API boundary. This is a concrete deployment blocker for treating payment idempotency as fully enforced.

The same catalogue review found remaining SECURITY DEFINER trigger/legacy cleanup routines with `search_path = public` or `public, pg_temp`. Their inspected bodies use schema-qualified application relations. Added the forward-only repository migration `20261217113558_pin_trigger_and_legacy_cleanup_search_paths.sql` to set an empty search path for those six trigger functions and two non-API legacy cleanup routines. This migration changes no function bodies or EXECUTE grants, has focused regression coverage, and is **not applied** to Supabase. It must be tested on a non-production database before any production rollout.

The read-only function-definition review covered the live member-management, matter access, document lifecycle, payment, billing-summary, public-intake, calendar-feed, time-entry and audit routines returned by the SECURITY DEFINER inventory. This was a targeted source/catalogue review, not a full independent penetration test. Cross-tenant and adversarial RLS tests, authentication lifecycle checks, and live verification after migration remain outstanding.

### Required deployment sequence

1. Create or use a non-production Supabase branch/project and apply the pending repository migrations in order, resolving any migration-history or SQL errors there first.
2. Exercise payment idempotency and verify the five-argument overload is no longer executable by `anon` or `authenticated`.
3. Exercise document upload, version finalisation, failed-upload cleanup, matter ethical walls, billing aggregates and matter time entries under owner, solicitor and staff roles across two firms.
4. Verify trigger audit records and empty search paths after the new hardening migration.
5. Only then plan a production migration window with explicit approval. Do not enter real client or matter files until the deployed schema, private Storage policies and recovery behaviour have been verified.
6. Enable leaked-password protection through Supabase Auth configuration and verify the setting; it is not addressed by a SQL migration.

A repository migration-ordering check found two duplicate 14-digit migration version prefixes, which would prevent a clean ordered Supabase migration run. After verifying that the connected project's history contains none of the 17 December migrations and that it has no development branches, the pending document matter-integrity migration was assigned version `20261217221000` and the pending Storage cleanup verification migration `20261217241000`. The affected test path was updated and a repository test now rejects duplicate migration versions. This correction is repository-only; no database migration was applied.

### Confirmed live failed-upload cleanup gap

A focused read-only query of the connected database confirmed that `complete_failed_document_version_cleanup(uuid, uuid)` is executable by `authenticated`, but its currently deployed function body contains no `storage.objects` existence check. The repository's pending `20261217113551_verify_storage_removal_before_cleanup.sql` adds that independent check before setting `storage_cleaned_at`. Until the migration is tested on non-production and then explicitly approved/applied, the deployed RPC can accept the existing server-side cleanup assertion without independently verifying that the private Storage object row is gone. The RPC still checks active membership, uploader ownership, firm/document scope and matter access; the missing storage-state verification is the specific gap. Do not describe failed-upload cleanup as independently verified in the live project yet.

The live `legal-documents` bucket is confirmed private (`public = false`) with a 50 MiB bucket limit. The inspected Storage object policies require a matching document version and matter-access predicate for reads, and uploader/status checks for pending/failed upload writes and deletes. This is a catalogue/policy inspection, not an adversarial Storage test.

### Confirmed live billing ethical-wall gap

A focused read-only review of the deployed `get_firm_billing_summary(uuid)` and `get_invoice_payment_totals(uuid, uuid[])` definitions confirmed that both currently aggregate across all invoices in the firm after checking only owner/solicitor role; neither filters invoices through `can_access_matter`. The deployed six-argument `record_invoice_payment` also checks role and firm, but does not verify access to the invoice's restricted matter before a new write or idempotent replay. These SECURITY DEFINER routines bypass table RLS, so this is a real matter ethical-wall exposure for solicitors who are members of a firm but not authorised for a restricted matter.

The repository already contains the targeted forward migrations:
- `20261217113508_respect_ethical_walls_in_billing_aggregates.sql` filters firm billing summaries and payment totals through `can_access_matter`.
- `20261217113511_enforce_matter_access_for_payment_writes.sql` locks the invoice and validates matter access before both new payment writes and idempotent replay.
- `20261217113522_respect_ethical_walls_currency_billing.sql` applies the same visibility boundary to the currency-aware aggregate.

All three are pending on the connected Supabase project. The legacy five-argument payment overload is also still executable and lacks both idempotency and the new matter-access check; `20261217113400_revoke_legacy_non_idempotent_payment_rpc.sql` is pending too. Treat these as priority deployment blockers. Do not process sensitive real-client billing data under the assumption that these repository-only fixes are already live.

## Production deployment verification — 17 December 2026

The 16 repository migrations created after the previously applied `20261216125548_user_preferences` migration have now been applied to the connected Supabase project. The migration ledger records all 16 as applied; repository migration filenames have been renamed to those exact ledger versions to preserve CLI alignment.

Live verification confirms:
- The legacy five-argument `record_invoice_payment` overload is no longer executable by `anon` or `authenticated`; the six-argument idempotent overload remains executable by authenticated users.
- `get_firm_billing_summary`, `get_invoice_payment_totals`, and the idempotent `record_invoice_payment` now include `can_access_matter` checks.
- `complete_failed_document_version_cleanup` checks for the absence of the private Storage object metadata row before recording cleanup.
- Document-version metadata validation and the initial-upload extension parsing correction are present in the deployed function definitions.
- Eight reviewed trigger/legacy cleanup functions have `search_path = ''`.
- `invoice_items` and `firm_invoice_counters` both have RLS enabled; authenticated direct writes are denied.

The post-deployment issue scan still reports three public SECURITY DEFINER endpoints used for intended public features, 33 authenticated-callable SECURITY DEFINER functions, and leaked-password protection disabled. Continue reviewing the authenticated functions individually; their execute grants alone do not establish a vulnerability, but their SECURITY DEFINER bodies must enforce `auth.uid()`, firm membership and matter ethical-wall checks where appropriate. Enable leaked-password protection in the Auth project settings and verify it separately.

The migrations were deployed directly to the connected project under explicit user authorization. No staging branch was available. Future major production batches should be validated on a separate staging database first. The deployment does not substitute for adversarial two-firm RLS/ethical-wall tests, end-to-end upload and cleanup tests, or payment workflow testing with controlled test records.

- Supabase organisation plan is currently Free. Supabase's current password-security documentation states that built-in leaked-password protection is available on Pro and above; it therefore cannot be enabled on the current plan. This is a plan limitation, not a missing SQL migration. Reassess if the organisation upgrades; do not claim this protection is enabled.


## Live RLS policy-composition repair — 18 December 2026

A broader read-only audit of the connected database found a critical policy-composition problem. PostgreSQL combines permissive RLS policies with **OR**, not AND. Several tables had a generic firm-member or role policy alongside a separate ethical-wall policy. The generic policy therefore allowed access to rows that the ethical-wall policy was intended to exclude.

The following affected tables were corrected with a forward-only migration:
- `communications`
- `document_activity`
- `document_folders`
- `documents`
- `document_versions`
- `invoices`
- `matter_disclosure_items`
- `matter_events`
- `matter_evidence_custody_events`
- `matter_evidence_items`
- `matter_parties`
- `matters`
- `payments`
- `tasks`

The replacement policies combine firm membership/role checks and matter access in the same command-specific policy. Firm-wide records with nullable `matter_id` remain visible where intended; matter-bound records require `can_access_matter`, while documents and document activity use `can_access_document`. Restricted matter creation remains owner-only. Existing owner/solicitor/member write roles were retained where they were previously intended.

Two live migrations were applied and are now present in the repository with exact migration-ledger version prefixes:
- `20261218114456_secure_document_version_read_access.sql`
- `20261218114714_enforce_matter_ethical_wall_policies.sql`

The first repair also corrected a functional permission gap: the application reads `document_versions` directly for version history, resume state and signed-link preparation, but the authenticated role had no SELECT privilege on that table. SELECT is now granted, governed by a row policy using `can_access_document`. Direct INSERT, UPDATE and DELETE remain denied to authenticated clients; version writes remain through guarded RPCs.

Live post-migration checks confirmed:
- Repository and live migration histories both contain 86 versions, with no missing or extra version prefixes.
- Authenticated `document_versions` SELECT is granted; INSERT, UPDATE and DELETE are not.
- The previous broad document-version SELECT policy and permissive ALL policy are gone.
- The affected tables now have command-specific policies whose expressions include the required matter/document access checks.
- The previous generic firm-member read/update policies and broad ethical-wall ALL policies were removed from the affected tables.

Regression coverage was added in:
- `src/lib/legalos/document-version-read-access-security.test.ts`
- `src/lib/legalos/matter-ethical-wall-policy-composition.test.ts`

**Important verification limit:** These are live catalogue/policy checks and source-level regression tests. No dedicated staging project or two-user adversarial fixture environment exists yet. Do not claim the entire tenant-isolation model is proven until real authenticated tests exercise two firms, multiple roles, suspended members and restricted matters against the deployed database and Storage API.

The Supabase security advisor continues to report three intentionally public SECURITY DEFINER endpoints, 33 authenticated-callable SECURITY DEFINER functions and leaked-password protection disabled. These warnings remain under individual review; do not revoke grants in bulk. The current Free plan does not expose the built-in leaked-password protection setting.

The older deployment notes above describe the state at their own dates. This section is the latest verified RLS policy-composition status.


### Additional live Storage policy repair — 18 December 2026

A subsequent audit of every policy on `storage.objects` found the same permissive-policy composition flaw in a broad `ALL` policy named `Private legal storage ethical wall`. Because it allowed any matching document with matter access, it OR-ed around the command-specific rules requiring an available version for reads, uploader ownership for pending writes, and uploader ownership plus failed status for deletes.

The project has exactly one Storage bucket, `legal-documents`. The broad policy was removed with migration `20261218115056_remove_permissive_storage_all_policy.sql`; the four command-specific policies remain. Live verification confirms the broad policy is absent and the remaining policies retain:
- SELECT: matching version must be `available` and matter-accessible.
- INSERT: matching version must be `uploading`, uploaded by the current user and matter-accessible.
- UPDATE: same uploader-owned pending-version condition in both USING and WITH CHECK.
- DELETE: matching version must be `failed`, uploaded by the current user and matter-accessible.

The new regression assertion is in `src/lib/legalos/document-storage-version-policies.test.ts`. Repository and live Supabase migration histories now both contain 87 versions with exact prefix parity. This is still a policy-catalogue verification, not a substitute for authenticated adversarial Storage API tests.


## Live Supabase verification — 18 December 2026

This dated section supersedes earlier historical statements in this document that described the connected Supabase migrations as unapplied or unverified. It records a limited live verification snapshot, not an independent security certification.

- Connected project `lxrairlqtdyfdoasuytw` is `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-northeast-1`. This is not an Australian region.
- The repository contains 89 SQL migration files and the connected database reports 89 applied migration versions. All version prefixes match.
- Live catalogue verification found RLS enabled on all 34 public tables, no remaining `FOR ALL` policies across public and Storage schemas, and four command-specific policies on the private `legal-documents` Storage bucket.
- The live matter ethical-wall policy-composition repair covers communications, document activity/folders/documents/versions, invoices, disclosure/evidence records, events, parties, matters, payments and tasks. The Storage ALL-policy bypass was also removed. Authenticated direct INSERT/UPDATE/DELETE on `document_versions` remains denied; authenticated SELECT is governed by the document/matter-aware policy.
- The Supabase security advisor reports one informational RLS-enabled/no-policy table: `firm_invoice_counters`. Direct anon/authenticated table privileges are all denied and no policies exist. This is intentional: invoice numbering accesses the counter only through the SECURITY DEFINER invoice-creation RPC, which checks authenticated identity, owner/solicitor role, matter access, firm/client relationship and idempotency.
- The advisor reports three anon-callable SECURITY DEFINER functions for intentionally public calendar-feed and website-enquiry endpoints, and 33 authenticated-callable SECURITY DEFINER functions. Search paths are pinned, but grants and function bodies still require individual review. These warnings must not be addressed with blanket revocations.
- The performance advisor reports 40 foreign keys without covering indexes and 30 currently unused indexes. The connected project has almost no representative business data; do not add or drop indexes solely from these counters. Re-evaluate with staging query plans and representative workloads.
- A final RLS/privilege scan found no other RLS-enabled public table with zero policies. `firm_invoice_counters` is the only such table and has no client grants.

### Remaining production blockers

- No separate staging environment has been established.
- Australian data residency has not been achieved or contractually verified.
- Client-computed SHA-256 fingerprints are not server-side integrity verification.
- Malware scanning/quarantine, OCR, retention/legal holds, independent object backup/restore and restore drills remain incomplete.
- No authenticated adversarial two-firm/ethical-wall integration suite has been run against a dedicated staging database.
- Leaked-password protection remains disabled on the current Free plan.
- Independent security and privacy/vendor review remains required before real client data or commercial release.

Do not describe LegalOS as production-ready or suitable for unrestricted real legal client documents on the basis of these catalogue and static-test results.


### Matter-write TOCTOU serialization — 18 December 2026

- Migration `20261218121227_serialize_matter_writes_with_ethical_wall_changes` applies a shared parent-matter row lock before access checks in six privileged write RPCs: invoice creation, invoice issue, idempotent payment recording, matter time entry, court-event adjournment and document checksum metadata updates.
- Invoice issue now checks the matter ethical wall before returning an already-issued invoice on a retry.
- Document checksum mutation now follows document → matter → version lock order and re-reads the version after locks are acquired.
- The migration was applied and live catalogue verification confirmed all six functions have fixed search paths, authenticated execution, no anon execution, and shared matter lock before the access check. The legacy non-idempotent payment overload remains unavailable to authenticated and anon roles.
- These locks serialize with `set_matter_access`, which locks the matter row `FOR UPDATE`. This closes the identified check-then-write race for these RPCs under PostgreSQL row-lock semantics.
- Static tests and catalogue inspection do not replace two-session concurrent transaction tests. No staging project exists; real concurrency/adversarial testing remains an explicit release gate.
- This does not implement server-side file-byte checksum verification. The checksum remains client-computed; only its metadata write is now serialized with matter access changes.


### Direct RLS matter-write serialization — 18 December 2026

- Direct authenticated writes to matter-bound tables can race a concurrent ethical-wall change unless the parent matter is locked through commit. RLS predicates alone do not provide this serialization.
- Migration `20261218121714_serialize_rls_matter_writes_with_ethical_wall_changes` adds a SECURITY DEFINER BEFORE-write trigger to 11 matter-bound tables. The trigger locks old/new matter rows `FOR SHARE` in deterministic order, validates firm ownership and active membership, then re-checks matter access. It covers INSERT/UPDATE/DELETE where supported by the table's existing grants; evidence custody is INSERT-only.
- Trigger function has an empty search path and no direct anon/authenticated EXECUTE grant. It fails closed without an authenticated user identity; future service-role background processing must use a separately reviewed, explicitly scoped path.
- Live verification confirms 11 enabled triggers, 34/34 public tables with RLS enabled, and zero permissive FOR ALL policies. Repository and Supabase migration histories match at 89 versions.
- The implementation includes a nested-trigger exception for parent-matter FK cascades. Real concurrent two-session testing is still required to validate lock behaviour and cascade paths in staging.
- This is an additional serialization control, not proof of production readiness. The project has no staging environment and remains in `ap-northeast-1`; Australian data residency, adversarial testing, independent review, document quarantine, server-side byte verification and backup/restore remain outstanding.


### Direct RLS matter writes and operational recovery — 18 December 2026

- Migration `20261218121714_serialize_rls_matter_writes_with_ethical_wall_changes` adds 11 enabled BEFORE-write triggers across matter-linked tables. The SECURITY DEFINER trigger locks old/new matter rows FOR SHARE in deterministic order and checks active membership, firm ownership and matter access before direct RLS-protected writes. Its function has an empty search path and no direct API-role EXECUTE grant.
- Live catalogue verification confirms all 11 triggers enabled, 34/34 public tables with RLS and zero permissive FOR ALL policies. The migration ledger matches the repository at 89 versions.
- The trigger intentionally fails closed when `auth.uid()` is absent. Background service-role writes require a separate reviewed path; do not weaken the guard to accommodate a future worker.
- The connected Supabase organization is on the Free plan. Its private `legal-documents` bucket currently has a 50 MiB per-object limit and the Free plan includes 1 GB Storage Size. Supabase's published Pro/Team included Storage Size is 100 GB, with configurable per-file maximum up to 500 GB; Enterprise is custom. Terabyte-scale use needs an explicit cost, quota, egress and residency decision.
- Supabase database backups do not include Storage object bytes. The current project has no verified off-site object backup or restore drill. The runbook is `docs/operations/BACKUP-AND-RESTORE.md`; it is a plan, not an operational backup.
- Last read-only data snapshot: 2 Auth users, 1 firm, 1 matter, 0 documents, 0 document versions and 0 objects in `legal-documents`.
- Real two-session concurrency testing, Australian-region staging, server-side byte verification, malware quarantine, retention/legal holds and a successful database-plus-object restore remain release gates.

### 19 December 2026 — Calendar link replacement and public functions

Concurrent calendar link creation could leave two working links because neither transaction could see the other transaction's uncommitted insert. Reproduced with two active rows in a disposable cluster. The live preflight found zero duplicate active groups. Migration 20261219135957 locks the active caller membership for both operations and enforces at most one active token per user and firm. No existing tokens were rewritten. Both functions retain authenticated-only API execution and an empty search path. A later creation can supersede an earlier link before its response arrives. Revocation cannot retract already downloaded calendars or remove bearer URLs from external systems.

The public-schema review found 47 definer signatures. The disposable test checks each against tests/database/definers.json, rejects expanded API access and checks search paths. Anonymous access is limited to public_intake_firm, submit_public_enquiry and calendar_feed_events. The last function still returns client names and matter details by design. Protect feed URLs as credentials. The intake cap is per firm and can block legitimate submissions under abuse. Hosted HTTP rate controls, access log redaction and per-function business authorisation review remain open.

The app's calendar route now sends private no-store and no-referrer headers for successful and unsuccessful responses. Calendar files omit free-text matter and event titles. Alarm descriptions omit client names. Calendar summaries still contain client names and may appear in a device notification. The underlying anonymous RPC still provides titles with a valid link. Review that projection and the firm's device and external-calendar rules before use. The UI keeps a returned secret in the current dialog state and avoids returning it as React Query mutation data. Closing a dialog does not revoke a link.

### Document and billing controls since 4ddc5e4

- The on-demand document check reads private Storage with the caller's session and repeats the scoped metadata read. A concurrent revocation can occur after a check. The result has no authority to release or promote a version. The upload hash is supplied by the uploader. Independent ingestion, scanning, quarantine, durable evidence, distributed throttling and egress monitoring remain open.
- Verified previews use temporary local browser URLs. A viewer can keep already fetched bytes. Header and filename checks reject obvious mismatches but cannot make active content safe. Test browser isolation and policy settings before enabling sensitive workloads.
- Live 20261219141614 exposes a bounded metadata export using invoker RLS and an empty search path. Test elevated query cost and timeout behaviour on large libraries. Live 20261219142018 closes the NULL extension case on initial and subsequent document reservations. Existing data was unchanged.
- Payment receipts recheck owner or solicitor membership, scope by firm, invoice and payment, and require an RLS-visible payment and invoice. The response is private and uncached. Check hosted PostgREST embedding and real role revocation. Browser-generated PDFs and CSV exports become user-controlled copies and require an organisational retention policy. Receipts have no cryptographic attestation or external settlement check.
- Matter drafts use create_firm_invoice with a retry key. The former app handler inserting draft rows directly was removed. This change does not alter database grants. Confirm that all clients use the supported path and audit direct invoice privileges separately.

### Payment reconciliation

The POST report checks owner or solicitor membership before querying the selected firm's payments under caller RLS. A left invoice join allows the report to detect a missing currency and refuse the entire result. One ordered request with an exact count limits the export to 1,000 payments. The endpoint rejects duplicate references, incomplete results and unsupported data. The browser requests a new report on export. Previously viewed records and downloaded copies cannot be revoked.

The comparison field stays in component state and is omitted from requests and CSV. Only gross receipts visible to the caller contribute to a match. Restricted matters, bank fees, refunds or different settlement dates may cause differences. A match has no authority to change a ledger or certify settlement. Test hosted role changes, resource limits and export retention before release.

### Client matter finder and court preparation

The finder uses an authenticated no-store POST. Active membership and client visibility are checked before a caller-scoped query filters by firm and client. Only ID, title, reference, practice area and status are returned. The finder drops responses after a scope change. Search words are allowlisted and combined through fixed PostgREST field names. Existing write handlers recheck the selected matter. Test repeated OR filters and live revocation on hosted PostgREST before release.

The nearest scheduled event query uses the caller’s session, firm and focused matter. The timestamp represents the start of the profile reads. Several queries contribute to a snapshot, so concurrent changes may appear inconsistently. Printed copies may outlive access rights. The app print button waits for refresh, but browser printing remains available. Check original sources before using a court preparation sheet.

### Fee summaries and recovery controls

Migration 20261219211704 uses SECURITY INVOKER with an empty search path. Billing role and client visibility are mandatory. A focused request also requires a visible matter belonging to the specified client. Matter-linked invoices require a visible matching matter even when the invoice contains a client ID. Payments join on firm and invoice under RLS. Results contain per-currency totals and counts only. The caller supplies the reporting date for overdue classification. Verify performance and visibility on hosted role changes.

The paired cold restore rehearsal checks synthetic local copies. Strict revision comparison requires the source inventory to record the expected current_version_id on each object. A manifest regenerated from the restored database cannot independently establish the intended revision. A hosted restore and separate proof of inventory authenticity remain required.

### Matter register access and completeness

People lookup uses an authenticated POST, fixed name and role predicates, exact counts and a stable ID tie-breaker. A missing contact column can trigger a legacy projection with the same filters. Permission failures do not trigger that replay. Editing and removal include person, matter and firm IDs.

The evidence preview uses the newest 50 matter-wide handling events. When that list is incomplete, per-exhibit history checks matter access, verifies the exhibit and reads under the caller’s session. Each page includes firm, matter and evidence predicates. No custody mutation privileges changed. Offset pages can shift during concurrent activity. A paged display is unsuitable as an immutable audit export.

Disclosure counts use independent scoped requests. Concurrent changes can cause momentary differences between the register totals and displayed records. The reporting day follows the schedule zone. Missing counts produce an error. Hosted browser checks for revoked access, late responses, date rollover and stale cached pages remain open.

### Counsel brief working copies

The Brief builder lists current active PDFs under caller RLS, checking role, matter access, firm and client. Only owner and solicitor sessions see this workflow. The underlying individual document download policy is unchanged. A signed-link audit event proves link issuance only. A failed assembly may already have issued links. The local file, its delivery and any later use are outside the audit log. The final recheck narrows the revocation window but cannot revoke bytes already downloaded.

Treat both the JSON plan and PDF as confidential, unencrypted exports. Plans carry instructions and source metadata. They cannot supply a download URL. Imported plans are untrusted and can mislabel content or select inappropriate pages. Review even when versions match. No automatic forwarding, server-side draft storage or browser persistence of drafts.

PDF embedding is neither sanitisation nor redaction. Resources can include hidden content. Use only vetted, flattened material and retain originals. Interactive fields and annotations on selected pages are rejected. Appearance, signatures and layers require manual verification. Compressed bytes and output page count are bounded, decoded memory and synchronous parser work are not. Test hostile file handling in isolation and add worker termination, quarantine and managed export controls before wider rollout.

### Collections and register searches

Receivables use the caller session, an explicit billing role check, the selected firm and existing invoice, payment, client and matter RLS. Exact parent counts and an embedded count per payment collection guard against API truncation. Counts cannot detect payments hidden by inconsistent RLS, so retain paired invoice and payment visibility tests. Current outstanding balances include all recorded payments. Re-reading the snapshot before output reduces stale exports but cannot recall downloaded files or clipboard data. Never infer that a visible statement covers restricted matters. No email or automated collection action occurs.

Evidence and document searches use authenticated POST requests and private no-store responses. The evidence query uses fixed column names with quoted literal search operands. Document options are scoped by both matter and firm. Link mutations retain their own checks. Search terms may be sensitive. Avoid request body logging. Test deployed PostgREST parsing of punctuation and revocation before wider use.

### Chronology and brief processing

The chronology uses the signed-in session, explicit firm and matter filters, a matching client and matter lookup and access checks before and after reading. The ten queries each run under RLS. They do not share a single transactional snapshot. Exact counts detect truncation. The application reloads the report before CSV export, but simultaneous changes can still occur. Subjects and filenames remain sensitive. The existing communications write stores internal notes and does not guarantee idempotent retries.

BriefBuilder now uses a dedicated module worker. The main thread controls ticket issuance, byte verification and final access checks. Only ordered requests for selected entries receive verified buffers. A 60-second watchdog covers each processing stage and the worker terminates on completion, failure or cancellation. This improves responsiveness. It provides neither a separate security origin nor a hard memory limit. Retain quarantine and hostile-input review as release requirements.

### Practice review and staff coverage

The authenticated POST checks membership before and after loading four firm-scoped registers. Each uses caller RLS and exact counts. Inner joins restrict child records to accessible open matters. The existing privacy-aware directory supplies active member labels. The review shows no inaccessible workload totals. A partial directory can make a member appear unavailable. The CSV contains sensitive matter names, references, staff and event labels. It uses the existing spreadsheet formula escaping.

The board uses the existing task permissions and transactional checklist RPC. The UI checks for duplicate open titles and re-reads the matter before submission. The read and write are separate transactions. Concurrent submissions may duplicate tasks, and a matter can change between verification and insertion. Existing database access and assignment rules remain authoritative. Check the queue after uncertain writes. The review has no authority to calculate or change statutory deadlines.

### Time allocation and invoice integrity

Migration 20261219234341 adds time_invoice_links with RLS and no direct authenticated writes. Read access requires billing role, matter access and a matching visible invoice. The draft_time_invoice definer has an empty search path and authenticated-only API execution. It checks the active billing role, locks the matching client matter for share before checking access and locks the selected time rows in UUID order. It creates a new invoice through create_firm_invoice using a server-generated key. The unique time identifier is the final defence against duplicate allocation. A failed allocation rolls back the draft and invoice counter. Repeat submissions fail if the time was already used. They do not return the first invoice.

Work logs remain editable. Original minutes, source revision and rate are retained after time corrections or deletion. No description is copied from the database into invoice text. The caller supplies reviewed wording. The database validates currency, tax and current billable records but does not verify contractual rates or earlier manual charges. A deleted parent invoice or matter cascades to its allocations. A void status retains them. No automatic release or correction workflow is provided. Reads of links and work logs are separate snapshots. Treat the discrepancy check as advisory and recheck before issue.

### Matter cost review

The POST reader checks the billing role, ethical wall and firm/client/matter relationship before and after a caller-RLS invoice query. The query scopes invoices by firm and matter and embeds line details and allocation positions under their existing read policies. It does not request notes, payment details or time descriptions. It rejects missing parent counts, over 1,000 invoices, unsupported currencies and inconsistent structured totals. A legacy invoice with no visible lines contributes its stored total. The absence of visible details is not evidence that the work was never billed.

Comparison uses local draft wording and descriptions. No automatic linkage, historical adjustment or sending occurs. CSV generation rechecks the report before exporting. Neither the export nor the comparison locks the ledger. The CSV excludes invoice line descriptions but contains matter identifiers, invoice numbers, amounts and user-supplied phase labels. Existing spreadsheet escaping applies. No new schema or permissions.

## Estimate review controls

Migration 20261220001543 restricts reads to authorised owners and solicitors within the firm, matter and client scope. Authenticated users cannot write directly. The restricted record_cost_revision function locks the matter, checks access and expected revision, recomputes costs and enforces independent decisions. Only the submitter can withdraw. Approval and submission check the non-void invoice aggregate in the selected currency. Offsetting changes with the same total go undetected. Review source invoices separately.

Isolated database tests covered concurrent saves, cross-firm scope, revoked access, self-approval, replay, changed invoice totals and rollback. Connected checks inspected metadata only. Repeat with synthetic users in hosted staging before relying on the workflow operationally.

## Pending estimate pagination

The authenticated server request applies firm scope and existing RLS before counting and paging. The exclusion filter uses the authenticated identity. Inputs constrain age, currency and offsets, and partial responses fail closed. Counts change as access and decisions change. Offset navigation can skip a row after a concurrent decision, so refresh from the first page before concluding review.
