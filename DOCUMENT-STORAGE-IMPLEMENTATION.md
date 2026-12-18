# Legal document storage and lifecycle

This document describes the implementation currently present in the repository. It replaces the earlier metadata-only design notes, which no longer describe the live code.

## Current implementation

- The private Supabase Storage bucket is named `legal-documents`.
- `documents` stores the logical filing record: firm, client, matter, folder, category, description, tags and workflow status.
- `document_versions` stores immutable file revisions. A successful upload becomes the current version; a new revision receives a new storage path rather than overwriting the previous file.
- The upload server function validates active firm membership, the permitted file extension/MIME mapping, a 50 MiB maximum, client/matter relationships and folder scope. The version-creation database RPC now independently enforces filename normalization, the same extension/MIME allowlist, non-null metadata, the size cap and a bounded version note; direct authenticated RPC calls cannot bypass those checks.
- Initial uploads use ordinary Supabase Storage uploads up to 6 MiB and TUS resumable uploads above 6 MiB. TUS progress is confirmed by the storage server; retry and resume use the last confirmed byte offset. If a session expires between the resume check and a chunk request, the uploader creates one replacement session and restarts safely from byte zero; a second expiry is surfaced for manual recovery.
- Quick Add's document-scan workflow uses the same shared uploader as the Document Centre, including file-signature validation, SHA-256 fingerprint calculation and TUS support for larger scans. It records the checksum before finalising the immutable version, so scans do not bypass the normal upload metadata path.
- A paused large upload can be resumed by reselecting the original file from the document version panel. The short-lived TUS URL is stored locally in the browser. It is not a permanent document link.
- Finalisation verifies that the object exists, marks the version available and updates the logical document's current-version pointer. It serializes on the logical document and prevents a slower, older upload from replacing a newer version that has already been finalised.
- Failed uploads remain distinguishable from available files. The original uploader can remove their own eligible failed uploads through the cleanup action. The completion RPC now verifies that the exact private Storage object metadata row is gone before it marks the version cleaned, so a direct RPC call cannot falsely report successful cleanup while leaving an inaccessible orphaned object.
- Version history and document activity are shown in the document detail view.
- Secure previews use short-lived signed URLs (60 seconds) for PDF and supported image types. Downloads use an authorised server-side version lookup and a short-lived signed URL.
- Storage policies resolve every object through its immutable `document_versions` row rather than the mutable `documents.storage_path` pointer. Reads require an available version; creation and resumable updates require the initiating uploader's pending version; failed-file cleanup is restricted to that uploader. Every operation also checks active firm membership and matter-level access.

## Important implementation boundaries

- Initial filing uses `create_document_with_initial_version`, a SECURITY DEFINER RPC that validates firm membership, matter access, client/matter/folder relationships, file size, extension/MIME pairing and tags, then creates the logical document and first pending immutable version in one transaction. If either insert fails, both roll back.
- The app's upload limit is 50 MiB per file. This is an application limit, not a statement about the Supabase project's overall storage quota.
- Resumable upload URLs are browser-local and temporary. They are not shared between devices or browsers. A user must reselect the original file to resume.
- The browser validates file signatures for supported PDF, Office, image, RTF and text formats before upload. Before transferring bytes, it calculates a client-computed SHA-256 digest and uses that digest as part of the TUS resume-session fingerprint. A saved resumable session therefore cannot be resumed using a different file that merely has the same name, size and modification timestamp. The same digest is recorded write-once on the uploading version after transfer and before finalisation. Uploads compare that digest against available versions and warn about exact-content matches. The lookup is firm-scoped and returns only documents the current user can access; records behind ethical walls are omitted without exposing their existence or counts. Duplicate detection is advisory and does not block intentional repeat filing. Older versions without a recorded checksum are not detected until re-uploaded or otherwise backfilled. The digest is client-computed, not independent server verification, malware scanning or server-side content sanitisation. OCR, document text indexing, automatic redaction, retention scheduler and legal hold workflow are not implemented yet.
- The Supabase project's actual region and Australian data-residency status have not been verified. Do not upload real client files until the firm confirms the project's region, applicable privacy obligations, backup/retention arrangements and contractual terms.
- A successful application build does not prove that the required migrations have been applied to the connected Supabase project. Confirm live schema and storage policies before real use.

## Key migrations already in the repository

Apply these migrations in timestamp order after the foundational schema migrations:

1. `20261215150000_add_direct_client_document_filing.sql`
2. `20261215160000_add_document_folder_hierarchy.sql`
3. `20261215170000_private_legal_document_storage.sql`
4. `20261215180000_immutable_document_versions.sql`
5. `20261215181000_document_activity_audit.sql`
6. `20261215181100_secure_document_previews.sql`
7. `20261215190000_matter_ethical_walls.sql`
8. `20261216110000_document_descriptions_and_tags.sql`
9. `20261216120000_document_version_ethical_wall_rpc_hardening.sql`
10. `20261216170000_atomic_document_upload_creation.sql`
11. `20261216180000_harden_atomic_document_upload_metadata.sql`
12. `20261216200000_align_storage_policies_with_document_versions.sql`
13. `20261216210000_remove_legacy_document_storage_policies.sql`
14. `20261216220000_atomic_failed_document_cleanup.sql`
15. `20261216230000_harden_document_download_audit_rpc.sql`
16. `20261217090000_prevent_stale_document_version_finalization.sql`
17. `20261217100000_document_version_checksums.sql`
18. `20261217110000_accessible_document_duplicate_detection.sql`
19. `20261217120000_document_version_history_index.sql`
20. `20261217130000_invoice_payment_idempotency.sql`
21. `20261217140000_server_side_document_search.sql` (superseded by migration 29)
22. `20261217150000_document_search_trigram_indexes.sql`
23. `20261217160000_document_library_pagination_indexes.sql`
24. `20261217170000_document_activity_history_index.sql`
25. `20261217180000_audit_document_description_and_tag_changes.sql`
26. `20261217190000_atomic_enquiry_conversion.sql`
27. `20261217200000_matter_time_entries.sql`
28. `20261217210000_matter_time_entry_corrections.sql`
29. `20261217220000_document_search_keyset_pagination.sql`
30. `20261217220000_document_matter_integrity_metadata.sql`
31. `20261217230000_validate_document_version_metadata.sql`
32. `20261217240000_verify_storage_removal_before_cleanup.sql`

This list identifies repository files only. It does not confirm that any migration has been applied to the production Supabase project.

## Before using real client documents

- Confirm the Supabase project region and whether it meets the firm's Australian data-residency and privacy requirements.
- Verify the private bucket, object-size limit and all storage policies in a non-production project.
- Test cross-firm isolation, suspended-member access, uploader ownership, matter ethical walls and signed-link expiry.
- Test small uploads, large TUS uploads, interruption/reselection, expired TUS sessions, failed upload cleanup, version replacement, preview and download.
- Verify that a failed or interrupted upload is never presented as an available current version.
- Decide and document backup, retention, deletion, legal hold, breach response and access-review procedures.
- Consider server-side malware scanning and deeper content inspection before making uploaded files available to other members. Browser-side signature checks and client-computed checksums can be bypassed or falsified by a modified client; they are not server-side content verification or a security substitute.

## Not yet implemented

- Malware scanning and file-content validation.
- OCR and searchable document contents.
- Retention schedules, legal holds and automated disposition.
- Firm-configurable storage quotas and usage reporting.
- Verified Australian data residency.


## Version fingerprints and duplicate candidates — 16 December 2026

Each document version can store a SHA-256 digest in `document_versions.content_sha256`. The browser calculates the digest using Web Crypto after the file has been uploaded, and an authenticated RPC records it while the version is still in the uploading state. The database allows the digest to be set once and prevents later changes.

**Important limitation:** the digest is calculated by the client. The server does not independently download the stored object and recompute the hash. A modified client could submit a false digest. The UI therefore labels it as client-calculated and not server-verified. It is a comparison fingerprint, not proof of authenticity, malware scanning, or trusted chain of custody.

The Document Centre displays the full recorded SHA-256 digest in version history. Older versions created before checksum support remain without a digest unless they are re-uploaded or a separately verified backfill is introduced.

The duplicate-candidate RPC compares exact recorded digests and returns only documents the caller is permitted to access. It applies firm membership and the matter ethical wall before returning document names or identifiers. It returns at most ten accessible matches and does not reveal hidden-match counts. The UI warning is advisory and never blocks filing. Documents without recorded checksums cannot yet be detected by this comparison.

## Version history and folder retrieval performance

- Version history is indexed by firm, document and descending version number to support the version panel's query order.
- Folder-tree retrieval uses deterministic 1,000-row pages instead of relying on one PostgREST response. It supports up to 20,000 folders and fails explicitly if a larger tree is detected rather than silently returning a partial folder structure.
- Document search is performed by a firm-scoped database RPC that searches related client, matter and folder names without fetching bounded identifier lists into application memory. The document register and history panels use keyset cursors rather than offsets, preventing newly inserted records from shifting the next page during browsing.

## Recent migrations

The history index migration `20261217120000_document_version_history_index.sql` follows the checksum and duplicate-detection migrations. Document version history uses `version_number` as its cursor; activity uses `(created_at, id)`; the document register uses `(created_at, id)`. All migrations listed in this document are repository changes only. Their presence on GitHub does not establish that they have been applied to the connected Supabase project.


## Server-side metadata search — 16 December 2026

The Document Centre now calls `search_firm_documents` for one database-side search across document names, descriptions, categories, tags, related client names, matter titles/references and filing-folder names. The query no longer fetches up to 1,000 related client, matter and folder IDs into application memory, so matching documents are not silently excluded merely because a related-record result exceeded that cap.

The function is SECURITY INVOKER, requires an authenticated active firm member, scopes all candidates to the selected firm and explicitly applies `can_access_document` before returning results. Existing table RLS remains in force. It returns a stable, newest-first page and a total count from the same matched set. Search treats SQL LIKE metacharacters as literal input. Results remain metadata-only: this does not search PDF, Word, image or other file contents, and it does not add OCR.

Migrations: `20261217140000_server_side_document_search.sql` and its forward replacement `20261217220000_document_search_keyset_pagination.sql`. The replacement removes the prior four-argument offset RPC and creates a five-argument keyset RPC. These are repository migrations only; they have not been verified against the connected Supabase project.


## Document search indexes — 16 December 2026

The database-backed metadata search is supported by PostgreSQL trigram GIN indexes for document names, descriptions and categories, client names, matter titles and references, and folder names. These indexes are intended to support the substring `ILIKE '%term%'` matching used by the search RPC. They do not index file contents or tags, and actual query plans should be checked against representative firm data before production sizing decisions.

Migration: `20261217150000_document_search_trigram_indexes.sql`. It enables the `pg_trgm` extension in the Supabase `extensions` schema when not already enabled and creates the indexes. The migration is committed but not verified as applied to the connected project.


## Library pagination indexes — 16 December 2026

The document register's stable newest-first page order is supported by a composite index on `(firm_id, created_at DESC, id DESC)`. Folder-tree retrieval's deterministic name/ID order is supported by `(firm_id, name, id)`. These complement the trigram indexes for substring matching. Actual query plans and index size should still be monitored with representative firm data.

Migration: `20261217160000_document_library_pagination_indexes.sql`. It is committed but has not been verified as applied to the connected Supabase project.


## Complete version and activity history — 16 December 2026

Version history and document activity now use server-side, bounded pages of 50 records, with exact totals and explicit controls to load older entries. The earlier fixed 100-row ceiling is removed. Activity ordering is deterministic by timestamp and event ID, and the new `document_activity_history_stable_idx` index matches that query. Both endpoints set private, no-store response headers and remain subject to the authenticated Supabase client and table RLS, including the matter ethical-wall restrictive policy.

Migration: `20261217170000_document_activity_history_index.sql`. It replaces the prior activity-history index with one that includes the stable ID tie-breaker. It is committed but not verified as applied to the connected Supabase project.


## Filing metadata audit coverage — 16 December 2026

The document metadata audit trigger now records changes to descriptions and tags as well as names, categories, status, client/matter associations and filing folders. The audit event records only the names of changed fields, not the description or tag values themselves, reducing the risk of duplicating potentially sensitive client information into the audit trail. The forward-only migration replaces the trigger definition and preserves the append-only activity model.

Migration: `20261217180000_audit_document_description_and_tag_changes.sql`. It is committed but not verified as applied to the connected Supabase project.


## Initial document upload extension parsing — 17 December 2026

The live `create_document_with_initial_version` definition was found to contain a doubled backslash in its standard-conforming SQL regular expression. PostgreSQL therefore treated the backslash as a literal character rather than matching the filename dot: a read-only query confirmed the bad pattern returns `matter.pdf`, whereas the intended single-backslash expression returns `pdf`. This prevented normal initial document uploads from passing the database extension/MIME allowlist even though the application-side validator accepted the file.

Migration `20261217250000_fix_initial_document_upload_extension_parsing.sql` replaces the brittle expression with final-extension extraction using `substring` and a single escaped dot. It retains the existing membership, client, matter, folder, tag, file-size and MIME checks, and pins the function search path. The corrected expression and NFKC support were verified with read-only SQL against the connected PostgreSQL database. The migration is pending and has not been applied to the connected Supabase project.

## Failed-upload cleanup verification — 17 December 2026

Migration `20261217240000_verify_storage_removal_before_cleanup.sql` hardens the authenticated cleanup RPC. The uploader and matter-access checks remain in place, but the database now checks `storage.objects` for the exact `legal-documents` object path before setting `storage_cleaned_at` or recording the cleanup audit event. Calling the RPC directly without first removing the object now fails rather than silently leaving an inaccessible orphan in private storage. The function remains idempotent for retries after successful deletion. This migration is pending and has not been applied to the connected Supabase project.

## Database-boundary validation for version metadata — 17 December 2026

Migration `20261217230000_validate_document_version_metadata.sql` hardens `create_document_version` itself rather than relying only on the trusted server action. It normalises path-like filename characters, rejects blank or oversized filenames, requires a MIME type, checks extension/MIME pairs against the same allowlist used by the upload action, enforces the 50 MiB limit, and bounds version notes. The existing active-membership, document-scope and matter ethical-wall checks and document-row lock remain in place. This is metadata validation only: it is not file-content inspection or malware scanning. The migration is pending and has not been applied to the connected Supabase project.

A read-only check of the connected project's Storage configuration confirmed that `legal-documents` is private, has a 50 MiB object limit, and has a MIME allowlist. Its current object policies require an exact `document_versions` row, uploader ownership for pending upload/update/delete, available status for reads, active firm membership and matter ethical-wall access. No Storage policy or bucket configuration was changed.

## RLS-aware matter integrity metadata — 17 December 2026

Migration `20261217220000_document_matter_integrity_metadata.sql` extends the keyset-paginated document search response with each accessible document's `matter_client_id` and `matter_exists` values. These are obtained through a same-firm `LEFT JOIN` to `matters` inside the existing `SECURITY INVOKER` RPC. The explicit `can_access_document` predicate and normal table RLS remain in force; a document behind an ethical wall is not returned, and its matter relationship is not exposed.

The Document Centre uses this metadata to calculate its missing-client and orphaned-matter record checks without downloading the entire matter directory. A capability marker is included in the RPC response. If the database has not yet received this migration and does not return the marker, the UI retains the previous full matter-directory fallback rather than silently treating missing metadata as a clean result.

This reduces redundant matter-directory retrieval, but it does not yet eliminate the Document Centre's full document-page loading for its existing client-side filtering and listing model. A later step should move integrity issue retrieval and the relevant filters to bounded server-side pages. The UI must continue to distinguish inaccessible records from genuinely broken relationships.

This is a repository migration only; it has not been applied to the connected Supabase project. Until it is applied and verified in a non-production environment, the UI uses the explicit capability marker to retain its prior full matter-directory fallback.


## Resumable upload identity hardening — 17 December 2026

The TUS session fingerprint now includes the SHA-256 digest of the selected file contents, in addition to the immutable storage path and file metadata. This prevents a different file with a coincidentally identical filename, size and modification timestamp from being appended to a partially uploaded object. The upload helper returns that same digest to the caller, avoiding a second full-file hashing pass before the version checksum is recorded.

The fingerprint namespace has moved from `legalos:tus:v1` to `legalos:tus:v2`; existing v1 browser-local sessions are intentionally not resumed under the new identity rules. The digest remains client-computed and is not independent server verification or proof of authenticity.
