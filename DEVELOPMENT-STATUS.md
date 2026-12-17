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
- Enabled the existing tests, TypeScript check and production build workflow on `work/**` branches, so ongoing development receives CI feedback without needing a pull request to `main`.
- Added a forward-only migration to harden the public intake and calendar-feed SECURITY DEFINER functions' search paths.
- Made public enquiry hourly rate limiting concurrency-safe by serializing submissions per firm before the rate-limit and duplicate checks. Existing validation, honeypot behaviour, duplicate suppression and public API grants are preserved.
- Added focused migration regression tests, including a guard against incorrectly doubled SQL regex escapes.

## Verification

- The CI run for the initial settings-validation and development-branch workflow changes passed: automated tests, production build and TypeScript checks.
- A subsequent CI run for the public enquiry hardening is in progress; inspect its result before treating the migration tests as verified.
- The connected Supabase project's current public-schema inventory reports 32 tables, all with RLS enabled.
- Supabase critical-severity checks currently report no findings. Warning-level SECURITY DEFINER exposure findings require per-function review; do not revoke grants indiscriminately because public intake and token-based calendar feeds intentionally expose limited endpoints.
- The connected project's latest reported applied migration is `20261216125548`. Later repository migrations, including the new public-intake hardening migration, are not to be assumed applied.

## Next priorities

1. Finish and inspect CI for the latest branch commit; resolve any test, type-check or build failures.
2. Review the Supabase warning-level SECURITY DEFINER findings function-by-function, confirming caller checks, tenant scoping, ethical-wall enforcement, search paths and intended grants before changing permissions.
3. Replace the Document Centre's full-browser relationship-integrity scan with RLS/ethical-wall-aware database summary and paginated issue queries. Preserve the current incomplete/error states and never report inaccessible matters as orphaned.
4. Design malware scanning, OCR/content indexing, legal holds and retention as separate, auditable workflows; do not represent metadata allowlists or client hashes as malware protection or server-verified integrity.
5. Verify all pending migrations on a non-production Supabase branch before requesting permission for any live application.
