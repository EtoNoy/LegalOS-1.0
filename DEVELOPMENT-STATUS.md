# LegalOS development history

> **Historical log:** This file preserves chronological development notes from earlier sessions. Some statements below describe the state at the time they were written and have since been superseded. Do not use old entries below as the current operational status.
>
> For current facts, read [docs/DEVELOPMENT-HANDOVER.md](docs/DEVELOPMENT-HANDOVER.md). It is the single current snapshot for the repository, CI and connected Supabase project.

Updated: 20 December 2026

## Current verified snapshot

- Repository: `EtoNoy/LegalOS-1.0`; primary branch: `main`.
- GitHub is the source of truth for application code, migrations, tests and documentation.
- The user has authorised necessary Supabase backend changes alongside repository development. Do not upgrade paid plans, incur new recurring charges or publish without explicit approval.
- Connected Supabase project: `lxrairlqtdyfdoasuytw`; status `ACTIVE_HEALTHY`; PostgreSQL 17.12; reported region `ap-northeast-1`.
- On 20 December 2026, the live migration history and repository migration filenames were compared: 97 live versions, 97 repository files, exact version-list match. See the development handover for the latest applied version and current CI.
- The connected region is not Australian. Do not represent the environment as Australian-resident or approved for real client data.
- Leaked-password protection is disabled and unavailable on the current Supabase Free plan.
- Latest CI must be checked against the exact current `main` commit; see the development handover for the latest verified run.

## Historical development notes

## Completed in this continuation

- Added server-side Zod validation for firm settings payloads. Individual values and the aggregate UTF-8 JSON payload are bounded below the database JSONB constraint, so oversized settings are rejected with an actionable message before an RPC/database write.
- Added focused unit tests for accepted values, oversized individual values, aggregate payload size and normal in-budget payloads.
- Enabled the existing tests, TypeScript check and production build workflow on `work/**` branches, so ongoing development receives CI feedback without needing a pull request to `main`. CI concurrency now allows an active verification run to finish instead of cancelling it on every subsequent push; only stale pending runs may be superseded.
- Added a forward-only migration to harden the public intake and calendar-feed SECURITY DEFINER functions' search paths.
- Made public enquiry hourly rate limiting concurrency-safe by serializing submissions per firm before the rate-limit and duplicate checks. Existing validation, honeypot behaviour and duplicate suppression are preserved; the endpoint remains callable by `anon` only, matching the earlier security migration rather than unnecessarily expanding access to `authenticated`.
- Added focused migration regression tests, including a guard against incorrectly doubled SQL regex escapes and checks that the public RPC remains anonymous-only.
- Added a second migration pinning the high-impact matter/document access helpers and public endpoints to an empty `search_path`. The function bodies were checked to use schema-qualified references. No function EXECUTE grants are changed by this migration.
- A live, read-only catalogue check confirmed the three public endpoints are intentionally `anon`-only. It also exposed that the first draft of the rate-limit migration would have widened the enquiry RPC to `authenticated` and reset already-empty paths; both issues were corrected in the branch before any live application.
- A further read-only review found that two billing aggregate `SECURITY DEFINER` RPCs bypassed invoice/payment RLS without applying matter ethical-wall checks. Added a forward migration to filter billing summaries and payment totals through `can_access_matter`, while retaining owner/solicitor role checks.
- The same review found that the idempotent payment-write RPC bypassed payment RLS and did not independently check access to a restricted matter invoice. Added a forward migration to lock the invoice and verify matter access before both new payment writes and idempotent replay responses. Added regression tests for these boundaries.
- Reviewed the live definitions of the remaining high-impact document/calendar/member functions returned by the security warning inventory. The inspected functions explicitly check firm membership, document access, matter access, uploader ownership or owner role as appropriate; this is a targeted review, not a full independent security audit.
- Added `supabase/migrations/20261217220000_document_matter_integrity_metadata.sql` to extend the existing keyset document search RPC with matter client/existence metadata through a same-firm left join under `SECURITY INVOKER`, preserving RLS and `can_access_document`. The Document Centre now uses that metadata for missing-client/orphaned-matter checks and avoids downloading every matter solely for this purpose. An explicit capability marker preserves the old full-matter-directory fallback until the migration is applied. Documented the remaining limitation: the existing client-side document register still loads document pages for its current filtering/listing model.
- Continued the function-by-function review of live `SECURITY DEFINER` routines. Confirmed that `create_document_version` correctly checks firm membership, document ownership scope, and matter ethical-wall access, but its database RPC did not independently validate filename/MIME pairing, despite the server action doing so. Direct authenticated RPC callers could bypass that application-layer check.
- Added `supabase/migrations/20261217113543_validate_document_version_metadata.sql` to enforce the same explicit document type allowlist at the database boundary, including filename normalization, filename/MIME pairing, file-size limits, non-null metadata, and bounded version notes. The existing document lock, membership check, and ethical-wall check are retained. Added focused migration regression tests. The migration remains pending and has not been applied to the connected Supabase project.
- Performed a read-only check of the live `legal-documents` Storage bucket and `storage.objects` policies. The bucket is private, capped at 50 MiB, and has an explicit MIME allowlist. Policies resolve objects through `document_versions`; only available and matter-accessible versions are readable, while upload/update/delete of pending or failed objects is uploader-scoped. No live Storage settings or policies were changed.
- The same review found that the authenticated failed-upload cleanup completion RPC trusted its caller's assertion that the object had already been removed. Added `supabase/migrations/20261217240000_verify_storage_removal_before_cleanup.sql` to check the exact `storage.objects` row is absent before recording cleanup, preserving uploader, membership, document and ethical-wall checks and retry idempotency. Added focused regression tests. This migration is pending and has not been applied to the connected Supabase project.

## Verification

- The CI run for the initial settings-validation and development-branch workflow changes passed: automated tests, production build and TypeScript checks.
- The workflow for commit `ddd1812` passed all 344 automated tests across 76 test files, the production build and TypeScript check. GitHub Actions completed successfully: https://github.com/EtoNoy/LegalOS-1.0/actions/runs/49961779608.
- The document matter-integrity metadata changes passed all 348 automated tests across 77 test files, the production build and TypeScript check: https://github.com/EtoNoy/LegalOS-1.0/actions/runs/49962347840.
- The document version metadata validation and failed-upload cleanup storage-verification changes passed all 354 automated tests across 79 test files, the production build and TypeScript check: https://github.com/EtoNoy/LegalOS-1.0/actions/runs/49964257342. The new cleanup regression tests confirm that a failed-upload version cannot be marked cleaned while its private Storage object metadata row still exists.
- A targeted live Supabase investigation found a deployed defect in `create_document_with_initial_version`: its extension regex contains a doubled backslash. A read-only PostgreSQL test confirmed the bad pattern returns `matter.pdf` instead of `pdf`, while the corrected single-backslash pattern returns `pdf`. This prevents ordinary initial document uploads from passing the database extension/MIME allowlist. Added forward migration `20261217113555_fix_initial_document_upload_extension_parsing.sql` and a regression test. The migration retains all existing membership, matter, client, folder and metadata checks. It is pending and has not been applied to the live project.
- The same live inspection confirmed that the legacy five-argument `record_invoice_payment` overload remains executable by `authenticated`; the six-argument idempotent overload also exists. The branch already contains `20261217113400_revoke_legacy_non_idempotent_payment_rpc.sql`, but it is not in the live migration history, so the legacy overload is still callable in production. This must be applied and verified before the payment hardening can be considered complete.
- The connected project has no Postgres, PostgREST or Storage ERROR-severity logs in the inspected 2026-12-17 03:00–04:05 UTC window. Earlier logs include failed exploratory queries and historical permission/RLS errors; they do not indicate a current failure in that window.
- The first billing regression run caught an over-broad test assertion that counted a migration comment as a SQL `SECURITY DEFINER` clause; it was tightened to count only the actual SQL clause. The first document-integrity run also caught an existing test that expected the old unconditional matter-directory load; that test was updated to assert the safe metadata-aware fallback.
- The first public-enquiry hardening CI run exposed one incorrect test expectation (the SQL checks `char_length(coalesce(...))`); the assertion was corrected and the rerun passed tests, production build and TypeScript checks.
- The connected Supabase project's current public-schema inventory reports 32 tables, all with RLS enabled.
- Supabase critical-severity checks currently report no findings. Warning-level findings include three intentionally public SECURITY DEFINER endpoints and 27 authenticated SECURITY DEFINER functions, plus disabled leaked-password protection. The public endpoints are not blanket grant-removal candidates: the website intake and token-based calendar feed are intended public APIs. Review every function's caller checks, tenant scoping, and exposure individually. Leaked-password protection is an Auth configuration setting rather than a SQL migration; it remains outstanding and has not been changed.
- Added a follow-up migration pinning the search path to an empty path for the matter/document access helpers and three deliberately public endpoints. Their SQL bodies use schema-qualified relations/functions; existing EXECUTE grants are left unchanged. Added regression tests for the function list and grant preservation.
- The connected project's latest reported applied migration is `20261216125548`. Later repository migrations, including both new hardening migrations, are not to be assumed applied.

## Next priorities

1. Inspect CI for the latest branch commit, including the new billing ethical-wall tests; resolve any test, type-check or build failures.
2. Continue function-by-function review of the remaining authenticated SECURITY DEFINER routines. Prioritise firm membership changes, matter access, document lifecycle and enquiry conversion; do not revoke intended RPC grants without verifying callers.
3. Continue moving Document Centre filter evaluation and integrity issue retrieval to bounded server-side pages. The new RPC metadata removes the redundant full matter-directory load after migration, but the current document register still loads all document pages for client-side filtering. Preserve incomplete/error states and never report inaccessible matters as orphaned.
4. Continue the function-by-function review of document lifecycle RPCs, especially version finalisation, checksum recording, download/preview activity, and failed-upload cleanup. Keep direct authenticated RPC callers in scope, not just the server actions that normally invoke them.
5. Design malware scanning, OCR/content indexing, legal holds and retention as separate, auditable workflows; do not represent metadata allowlists or client hashes as malware protection or server-verified integrity.
6. Verify all pending migrations on a non-production Supabase branch before requesting permission for any live application.
8. Enable and verify Supabase Auth leaked-password protection in project settings; confirm plan availability and test signup/password changes before treating the warning as resolved.

## Current continuation update — 17 December 2026

### Main branch work

- The Quick Add draft-invoice workflow was merged to `main` in PR #90. It supports client-level and matter-linked draft invoices, firm billing defaults, role checks, idempotent retries and cache invalidation. It creates drafts only; issuing/sending remains a separate action.
- Confirmed merge commit `6c5690b1ac16135449a469f4d62fe314e469229e` passed GitHub Actions run 50041116118 (automated tests, TypeScript and production build).
- Added `supabase/migrations/20261217113558_pin_trigger_and_legacy_cleanup_search_paths.sql` to pin six remaining SECURITY DEFINER trigger functions and two legacy cleanup routines to an empty search path. No function bodies or EXECUTE grants are changed.
- Added `src/lib/legalos/remaining-definer-search-paths.test.ts` to guard the exact function inventory and ensure this migration does not alter grants.
- Found two duplicate Supabase migration version prefixes that would prevent a clean ordered migration run. Renumbered the pending document matter-integrity migration to `20261217221000` and the pending Storage cleanup verification migration to `20261217241000`; updated the affected test path and added `src/lib/legalos/migration-version-uniqueness.test.ts` to prevent recurrence. The connected Supabase project's migration history and empty branch list were checked first.
- Updated `SECURITY-REVIEW.md` with the live Supabase catalogue review and concrete deployment blockers.

### Live Supabase verification (read-only)

- Connected project `lxrairlqtdyfdoasuytw` reports `ACTIVE_HEALTHY`.
- The applied migration history ends at `20261216125548_user_preferences`. Repository migrations dated 17 December are not yet applied.
- The live security advisor reports three intentionally public SECURITY DEFINER endpoints, 27 authenticated-callable SECURITY DEFINER functions, and leaked-password protection disabled. Do not blanket-revoke RPC execution; each function needs caller/tenant/ethical-wall review.
- Both the six-argument idempotent payment RPC and the legacy five-argument non-idempotent overload are currently executable by `authenticated`. The repository already contains a migration and regression test to revoke the legacy overload, but that migration remains pending on the connected project.
- Live RLS inventory confirms all inspected public-schema tables have RLS enabled. This does not replace adversarial cross-firm tests.

### Outstanding deployment and verification

1. Apply pending migrations to a non-production database/branch and test them in order. Two duplicate migration version prefixes were found and corrected in the repository: document matter-integrity metadata is now versioned `20261217221000`, and Storage cleanup verification is now `20261217241000`. A regression test now rejects duplicate 14-digit migration versions. The connected Supabase project and its branch list were checked before this correction; no 17 December migration had been applied there and no Supabase development branches existed.
2. Verify the legacy five-argument payment RPC is no longer executable after the revocation migration.
3. Test tenant isolation and ethical walls with two firms and owner/solicitor/staff roles.
4. Test document initial upload, version finalisation, cleanup, signed links and Storage policies against the deployed schema.
5. Verify billing aggregates, payment writes and time-entry RPCs after applying their migrations.
6. Enable and verify Supabase Auth leaked-password protection in project settings.
7. Continue moving Document Centre filtering/counts from full client-side page accumulation to bounded server-side queries without losing saved-view behaviour, integrity review accuracy or selection safety.

**Production caution:** no migration from the 17 December repository set has been applied to the connected Supabase project during this continuation. No production schema, Storage policy or Auth setting has been changed.

### Additional live Storage finding

- The connected `legal-documents` bucket is private and has a 50 MiB limit. Inspected object policies require matching document-version state, uploader ownership for pending/failed object operations, and matter-access checks.
- The live `complete_failed_document_version_cleanup(uuid, uuid)` RPC is executable by `authenticated`, but its deployed body does not check `storage.objects` before marking cleanup complete. The pending `20261217113551_verify_storage_removal_before_cleanup.sql` adds that database-side verification. This is a confirmed production deployment gap; the repository migration must be tested on non-production and then explicitly approved before application.

### Additional confirmed live billing risk

- Live definitions of `get_firm_billing_summary` and `get_invoice_payment_totals` aggregate firm-wide invoice/payment data without filtering restricted matters through `can_access_matter`.
- The deployed six-argument `record_invoice_payment` also lacks a matter-access check before new writes and idempotent replay. The legacy five-argument overload remains executable by `authenticated` and lacks idempotency.
- Repository migrations `20261217113508_respect_ethical_walls_in_billing_aggregates.sql`, `20261217113511_enforce_matter_access_for_payment_writes.sql`, `20261217113522_respect_ethical_walls_currency_billing.sql`, and `20261217113400_revoke_legacy_non_idempotent_payment_rpc.sql` address these issues, but all are pending in the connected project's live migration history. Treat this as a priority production blocker; do not use sensitive real-client billing data on the assumption these fixes are live.

### Document Centre recovery improvement — 17 December 2026

- The Document Centre now treats folder-query failures as library load failures instead of silently falling through to an empty-looking library state.
- The error notice offers a retry action. Failed next-page requests retry the same page cursor; initial/refetch failures restart the affected query; healthy query data is not unnecessarily restarted.
- Added `src/components/legalos/document-library-load-recovery.test.ts` to cover folder-error visibility and targeted retry behaviour.
- The migration-version collision correction also includes `src/lib/legalos/migration-version-uniqueness.test.ts`; the document matter-integrity migration test now references version `20261217221000`.

### Production Supabase deployment — 17 December 2026

Following the user's explicit instruction to develop the live backend alongside the repository, the 16 pending migrations from the 17 December development set have now been applied successfully to the connected project `lxrairlqtdyfdoasuytw` (Postgres 17.12, `ACTIVE_HEALTHY`). The Supabase migration ledger records all 16. The corresponding repository migration files were renamed to the exact versions recorded by Supabase so that future CLI deployments do not attempt to reapply them. Migration version uniqueness remains covered by `src/lib/legalos/migration-version-uniqueness.test.ts`.

The live deployment includes: legacy payment RPC revocation; member document-filing defaults; structured invoice creation and issue workflow; automatic matter-folder seeding; public enquiry rate limiting and deduplication; SECURITY DEFINER search-path hardening; matter ethical-wall filters for billing aggregates and payment writes; currency-aware billing summaries; document matter-integrity metadata; document-version metadata validation; firm analytics; independent Storage-removal verification for failed-upload cleanup; initial-upload extension parsing correction; and remaining trigger/cleanup search-path hardening.

During deployment, four SQL defects were caught and fixed in the repository before successful application:
- Structured invoice creation used an unquoted `position` output column and had a detached `FOR UPDATE` clause. The column is now quoted and the row lock is attached to its SELECT.
- Public enquiry hardening had an incomplete dollar-quote delimiter.
- Document-version metadata validation contained a duplicated malformed SQL tail.
- The two migration-version collisions identified earlier were resolved, and then all migration files were aligned to the actual versions recorded in the live Supabase migration ledger.

Post-deployment SQL verification returned:
- Legacy five-argument payment RPC: not executable by `anon` or `authenticated`; six-argument idempotent RPC remains executable by authenticated callers.
- Billing summary, payment totals and payment writes: all three live definitions now contain matter-access checks.
- Failed-document cleanup: live definition independently checks `storage.objects`.
- Document-version MIME/filename validation and initial-upload extension parsing fix: both present in live function definitions.
- Eight reviewed trigger/legacy cleanup functions: all now have an empty `search_path`.
- `invoice_items` and `firm_invoice_counters`: RLS enabled; authenticated direct writes to both tables are denied. Authenticated users can SELECT invoice items through the scoped policy/RPC workflow.

The latest Supabase issue scan still reports three intentionally public SECURITY DEFINER endpoints (calendar feed, public intake firm lookup and public enquiry submission), 33 authenticated-callable SECURITY DEFINER functions requiring function-by-function authorization review, and leaked-password protection disabled. These are not blanket reasons to revoke RPC execution; continue validating each function's auth, firm membership and matter scope. Auth leaked-password protection remains a project Auth setting to enable and verify.

The migrations were applied directly to the connected project under the user's explicit authorization. A separate staging project/branch was not available during this deployment; establish one before the next major production migration batch. The production deployment is now aligned with repository migration history, but end-to-end adversarial multi-firm tests and real document-upload/payment workflow tests are still required.

- Supabase organisation plan is currently Free. Supabase's current password-security documentation states that built-in leaked-password protection is available on Pro and above; it therefore cannot be enabled on the current plan. This is a plan limitation, not a missing SQL migration. Reassess if the organisation upgrades; do not claim this protection is enabled.
