# Legal document storage and lifecycle

This document describes the implementation currently present in the repository. It replaces the earlier metadata-only design notes, which no longer describe the live code.

## Current implementation

- The private Supabase Storage bucket is named `legal-documents`.
- `documents` stores the logical filing record: firm, client, matter, folder, category, description, tags and workflow status.
- `document_versions` stores immutable file revisions. A successful upload becomes the current version; a new revision receives a new storage path rather than overwriting the previous file.
- The upload server function validates active firm membership, the permitted file extension/MIME mapping, a 50 MiB maximum, client/matter relationships and folder scope.
- Initial uploads use ordinary Supabase Storage uploads up to 6 MiB and TUS resumable uploads above 6 MiB. TUS progress is confirmed by the storage server; retry and resume use the last confirmed byte offset. If a session expires between the resume check and a chunk request, the uploader creates one replacement session and restarts safely from byte zero; a second expiry is surfaced for manual recovery.
- A paused large upload can be resumed by reselecting the original file from the document version panel. The short-lived TUS URL is stored locally in the browser. It is not a permanent document link.
- Finalisation verifies that the object exists, marks the version available and updates the logical document's current-version pointer. It serializes on the logical document and prevents a slower, older upload from replacing a newer version that has already been finalised.
- Failed uploads remain distinguishable from available files. The original uploader can remove their own eligible failed uploads through the cleanup action.
- Version history and document activity are shown in the document detail view.
- Secure previews use short-lived signed URLs (60 seconds) for PDF and supported image types. Downloads use an authorised server-side version lookup and a short-lived signed URL.
- Storage policies resolve every object through its immutable `document_versions` row rather than the mutable `documents.storage_path` pointer. Reads require an available version; creation and resumable updates require the initiating uploader's pending version; failed-file cleanup is restricted to that uploader. Every operation also checks active firm membership and matter-level access.

## Important implementation boundaries

- Initial filing uses `create_document_with_initial_version`, a SECURITY DEFINER RPC that validates firm membership, matter access, client/matter/folder relationships, file size, extension/MIME pairing and tags, then creates the logical document and first pending immutable version in one transaction. If either insert fails, both roll back.
- The app's upload limit is 50 MiB per file. This is an application limit, not a statement about the Supabase project's overall storage quota.
- Resumable upload URLs are browser-local and temporary. They are not shared between devices or browsers. A user must reselect the original file to resume.
- The browser validates file signatures for supported PDF, Office, image, RTF and text formats before upload. Each completed version records a client-computed SHA-256 digest, write-once while the version is uploading. Uploads compare that digest against available versions and warn about exact-content matches. The lookup is firm-scoped and returns only documents the current user can access; records behind ethical walls are omitted without exposing their existence or counts. Duplicate detection is advisory and does not block intentional repeat filing. Older versions without a recorded checksum are not detected until re-uploaded or otherwise backfilled. The digest is client-computed, not independent server verification, malware scanning or server-side content sanitisation. OCR, document text indexing, automatic redaction, retention scheduler and legal hold workflow are not implemented yet.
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


## Version integrity fingerprints — implementation update

Each available version may display its recorded SHA-256 fingerprint in the version history. The full digest is shown alongside an explicit note that it was calculated by the uploading client and has not been independently verified against the stored object by a trusted server process. The fingerprint is useful for later comparisons and duplicate hints; it is not proof of authenticity, malware scanning, or tamper resistance against a malicious client.
