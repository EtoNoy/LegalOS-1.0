# LegalOS development continuation

Updated: 17 December 2026

## Working state

- Repository: `EtoNoy/LegalOS-1.0`
- Working branch: `work/legalos-continuation-dec17`
- Starting point: `work/settings-hardening-dec17` at `725737b0765c5cb5c2780bb48ba035be56728350`
- `main` has not been merged or deployed as part of this continuation.
- Supabase project changes have not been applied. Treat every new migration as pending until separately verified.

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
- Added `supabase/migrations/20261217230000_validate_document_version_metadata.sql` to enforce the same explicit document type allowlist at the database boundary, including filename normalization, filename/MIME pairing, file-size limits, non-null metadata, and bounded version notes. The existing document lock, membership check, and ethical-wall check are retained. Added focused migration regression tests. The migration remains pending and has not been applied to the connected Supabase project.
- Performed a read-only check of the live `legal-documents` Storage bucket and `storage.objects` policies. The bucket is private, capped at 50 MiB, and has an explicit MIME allowlist. Policies resolve objects through `document_versions`; only available and matter-accessible versions are readable, while upload/update/delete of pending or failed objects is uploader-scoped. No live Storage settings or policies were changed.
- The same review found that the authenticated failed-upload cleanup completion RPC trusted its caller's assertion that the object had already been removed. Added `supabase/migrations/20261217240000_verify_storage_removal_before_cleanup.sql` to check the exact `storage.objects` row is absent before recording cleanup, preserving uploader, membership, document and ethical-wall checks and retry idempotency. Added focused regression tests. This migration is pending and has not been applied to the connected Supabase project.

## Verification

- The CI run for the initial settings-validation and development-branch workflow changes passed: automated tests, production build and TypeScript checks.
- The workflow for commit `ddd1812` passed all 344 automated tests across 76 test files, the production build and TypeScript check. GitHub Actions completed successfully: https://github.com/EtoNoy/LegalOS-1.0/actions/runs/49961779608.
- The document matter-integrity metadata changes passed all 348 automated tests across 77 test files, the production build and TypeScript check: https://github.com/EtoNoy/LegalOS-1.0/actions/runs/49962347840.
- The document version metadata validation and failed-upload cleanup storage-verification changes passed all 354 automated tests across 79 test files, the production build and TypeScript check: https://github.com/EtoNoy/LegalOS-1.0/actions/runs/49964257342. The new cleanup regression tests confirm that a failed-upload version cannot be marked cleaned while its private Storage object metadata row still exists.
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
