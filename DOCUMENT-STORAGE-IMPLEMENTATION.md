# LegalOS document storage — implementation specification

Status: design only. No file upload, download or storage access is implemented by this document.

See `DOCUMENT-CENTRE-DESIGN.md` for the product information architecture and the proposed separation of filing scope, persistent folders, document categories, statuses and immutable versions. This storage specification should be read alongside that design.

## Current state

- The `documents` table stores document metadata, including `firm_id`, `matter_id`, `name`, `category`, `status` and nullable `storage_path`.
- The current matter workspace can create metadata-only document records.
- The current UI correctly states that actual upload, storage and secure sharing are not connected.
- The checked repository migrations create the `documents` table and firm-scoped metadata RLS, but do not create a Supabase Storage bucket or Storage object policies.
- `AGENTS.md` explicitly says not to edit Lovable-managed migrations by hand. Database/storage schema changes must be made through the Lovable-managed workflow, not by committing a hand-written migration.

## Required design

### 1. Private bucket

Create a private bucket named `legal-documents` through the supported Lovable-managed database/storage workflow.

Do not make the bucket public. Do not use a public object URL for client or matter documents.

Before provisioning, confirm the Supabase project's region, storage limits and the firm's data-residency requirements. Do not assume the project is hosted in Australia.

### 2. Object key

Use opaque, non-user-controlled object keys with tenant and matter boundaries, for example:

```
{firm_uuid}/{matter_uuid}/{document_uuid}/{version_uuid}
```

Keep the original filename in the `documents.name` metadata field, not in the storage key. Never accept a client-supplied arbitrary storage path.

Each new version should receive a new object key. Do not overwrite an existing legal document in place.

### 3. Authorization

- Every operation must require a valid authenticated user and an active membership in the relevant firm.
- Confirm that the document row belongs to the requested firm and matter before issuing any upload or download capability.
- Keep ordinary database access on the user's authenticated Supabase client; do not use a service-role client for routine firm operations.
- Storage policies must verify the bucket and the firm UUID in the first path segment against active firm membership. Upload, update and delete should be limited to the roles explicitly chosen for the firm's workflow; a conservative initial default is owner/solicitor only.
- Do not rely on a hidden button or client-side role check as a security boundary.
- Add cross-firm tests proving a member of firm A cannot read, overwrite, list or delete firm B's objects, even if they know an object key.

### 4. Upload flow

1. User selects a matter and file.
2. Server validates extension, MIME type, size and the user's role.
3. Server creates a document metadata row with a pending-upload state and a generated document/version identifier.
4. Server generates a short-lived signed upload URL for the exact server-generated object key.
5. Browser uploads directly to the private bucket using that URL.
6. Server verifies the object exists and its size/type, then marks the metadata row received/available.
7. Failed or abandoned uploads are marked for cleanup; do not leave a document marked available when the object is missing.

Initial limits should be configured deliberately (suggested starting point: 25 MB per file, with an allowlist such as PDF, DOCX, XLSX, common image formats and plain text). Confirm the firm's actual document needs before enforcing the allowlist. MIME type alone is not sufficient validation.

### 5. Download and sharing

- Downloads must be authorized server-side against the document row and active firm membership.
- Generate short-lived signed download URLs only after authorization.
- Never expose permanent public links.
- Do not build external client sharing links until expiry, revocation, access logging and recipient verification are designed.
- Avoid sending sensitive document attachments or long-lived storage URLs in ordinary notification emails.

### 6. Audit and lifecycle

Record upload, download, version creation, archive and deletion events with user, firm, document, timestamp and outcome. Do not store document contents or secrets in audit metadata.

Use soft archive for normal workflow. Define retention and secure deletion rules with the firm before implementing permanent deletion. Consider malware scanning and content inspection before making uploaded files available to other members.

## Acceptance checks before enabling uploads

- Private bucket exists in the intended region.
- Storage policies are applied and verified against active membership and role rules.
- Two-firm cross-tenant upload/download/list/delete tests pass.
- Suspended or removed members immediately lose storage access.
- Expired signed URLs stop working.
- Upload size/type validation and failed-upload cleanup work.
- Audit events are written for successful and denied access attempts where feasible.
- Build, lint and automated tests pass.
- A real upload and download are verified in a non-production test firm before client documents are used.

## Current implementation boundary

Until the bucket, policies and server-authorized signed URL flow exist, LegalOS must continue to describe document entries as metadata-only records. Do not label a metadata record as an uploaded file, show a download button, or imply that a document is safely stored.
