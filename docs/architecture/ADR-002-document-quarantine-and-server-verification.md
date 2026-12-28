# Architecture decision: document upload quarantine and server-side verification

**Status:** Partial implementation for [managed intake](../operations/MANAGED-INTAKE.md) only. Browser enforcement and live scanner verification remain open.
**Date:** 18 December 2026  
**Scope:** Legal document ingestion, malware scanning, integrity verification and availability

## Context

LegalOS currently stores document bytes in the private `legal-documents` Supabase Storage bucket and immutable version metadata in Postgres. The browser validates a supported extension/MIME pairing and a limited file signature, calculates SHA-256, uploads the object (ordinary upload or TUS), records the digest through an authenticated RPC and asks the database to finalise the version.

This is useful defence-in-depth, but the browser is not a trusted security boundary. A modified client can bypass browser validation and can submit a false digest. The current database checksum is explicitly client-computed. A successfully uploaded object must therefore not be treated as independently verified or malware-free.

The live project has no separate staging environment and reports region `ap-northeast-1`, not Australia. This decision deliberately does not authorise a live schema migration, a new paid scanner, or the use of real client documents.

## Decision

Implement document ingestion as a fail-closed, server-controlled state machine. A file is not previewable, downloadable, searchable as trusted content, or selectable as a current version until server-side verification and malware scanning have both passed.

The scanner must be replaceable through an adapter. Do not couple document records to one vendor's response schema or send legal documents to an external scanning service until its processing location, retention, subprocessors, DPA, security controls and contractual terms are approved.

## Required state machine

```text
uploading
   |
   v
uploaded_pending_verification
   |
   v
verifying_integrity
   |                 \
   | mismatch         \ match
   v                   v
rejected          pending_scan
                       |
                 +-----+-----+
                 |           |
               clean       infected
                 |           |
                 v           v
              available   quarantined
                 |
           later review / re-scan
```

Operational failures must remain distinguishable from security decisions:

- `verification_failed`: object missing, size mismatch, digest mismatch, unsupported or malformed content, or verification could not be completed.
- `scan_pending`: scanner has not produced a terminal result.
- `scan_error`: scanner unavailable, timeout, malformed response or provider error. Retry with bounded backoff; never treat an error as clean.
- `quarantined`: positive malware/suspicious-content verdict or policy block. No signed preview/download URL may be issued.
- `available`: only after the server independently verifies the stored object and an approved scanner returns a clean verdict.
- `failed`: upload/processing could not be safely completed and cleanup is pending or completed.

Use a separate scan/verifications record or append-only event history rather than overloading the existing upload status with vendor-specific details. Preserve immutable version identity and the existing failed-object cleanup guarantees.

## Trust boundaries and processing flow

1. **Authorise initiation.** The authenticated server function validates active firm membership, role, matter access/ethical wall, client/matter/folder relationship, file size and allowlisted type. It creates an immutable pending version and a unique opaque object key.
2. **Upload to a private quarantine location.** The browser receives only a short-lived, narrowly scoped upload capability. The quarantine prefix/bucket must not be readable through normal application Storage policies. Do not let the browser choose the final object key or write status fields.
3. **Verify server-side.** A trusted server worker reads the stored object from Storage, verifies object existence, byte length and actual SHA-256, checks file structure using server-side parsers, and records the algorithm, digest, byte count, verifier version and timestamp. Do not trust client-supplied digest or metadata as verification evidence.
4. **Scan.** Submit the object to the approved scanner through a provider adapter. Persist a stable job ID, scanner/provider identity, engine/signature version when available, verdict, timestamps and bounded diagnostic metadata. Avoid storing raw file content or sensitive excerpts in logs.
5. **Promote atomically.** Only a clean, verified version can be promoted to the final private storage namespace and marked available. Promotion must be idempotent and must not overwrite an existing immutable version. Reconcile interrupted copy/delete operations.
6. **Enforce at every read path.** Signed URL issuance, Storage SELECT policies, document search, duplicate detection, OCR/indexing, AI retrieval and download audit must all require an available, clean version. Quarantine and pending states must not leak filenames, counts, previews or content to users without a specific authorised review workflow.
7. **Retry and cleanup.** Use bounded retries and a dead-letter/review queue. Failed cleanup must remain visible and must not be marked complete until the exact object is confirmed absent. Scanner outages fail closed.
8. **Audit.** Append actor/system, firm, matter/document/version, transition, verification result, scan provider/job/verdict and timestamp. Never log signed URLs, access tokens, document bytes or full confidential text.

## Data model requirements

The implementation should capture, at minimum:

- lifecycle state and state-transition timestamps;
- server-verified checksum algorithm and digest, distinct from the legacy client-computed digest;
- verified object byte size, MIME/content classification and verifier version;
- scanner provider, scanner job ID, engine/signature version, verdict and scan timestamps;
- retry count, last safe error code and next retry time;
- quarantine object identity and promotion/cleanup timestamps;
- immutable object version/generation identifier where the provider exposes one.

Keep provider secrets in server-side secret management only. Do not expose service-role credentials or scanner API keys in browser code, database rows, logs or client-visible error messages.

## Security invariants

- Pending, verifying, scan-pending, scan-error, rejected and quarantined versions are never available through ordinary read paths.
- Client metadata cannot set a version to clean or available.
- A scanner timeout, missing verdict, unknown verdict, malformed response or provider outage is not a clean verdict.
- A stale worker cannot promote a version after it has been cancelled, superseded or moved to a terminal blocked state. Use compare-and-set transitions with a version/state token.
- A retry is idempotent and cannot create duplicate final objects or duplicate audit transitions.
- Matter ethical walls and firm membership are checked before upload creation, processing callbacks, status inspection, signed URL issuance and every user-visible retrieval.
- Scanner callbacks are authenticated and replay-protected; prefer worker-initiated polling if a trustworthy callback signature cannot be validated.
- Quarantine retention and deletion are governed by documented policy; do not silently purge evidence needed for incident investigation or legal hold.
- No document is sent to an AI model or OCR provider until it is available and the relevant provider has been approved for confidential legal data.

## Required tests and acceptance criteria

### Unit and contract tests
- Digest is recomputed from bytes read from Storage, not copied from client metadata.
- Same bytes produce the same digest; one-byte changes produce a mismatch.
- Unsupported, malformed, polyglot and size-mismatched objects fail closed.
- Clean, infected, suspicious, unknown, timeout, malformed and provider-error scanner responses map to the correct states.
- Replayed callbacks, duplicate queue deliveries, concurrent workers and stale transitions are idempotent.
- A clean verdict for one object/version cannot authorise another version.
- Quarantine objects cannot be read through normal signed URL or Storage policy paths.

### Database and integration tests
- Cross-firm, suspended-member and matter ethical-wall boundaries hold for upload, status polling, promotion, preview, download and audit.
- A user cannot directly update scan verdict, verified digest, lifecycle state or final storage key.
- A pending or quarantined document cannot become the logical document's current version.
- Promotion failure, object-copy interruption, cleanup failure and worker crash are recoverable without exposing the object.
- Scanner outage leaves the document unavailable and retryable.
- Every terminal transition has an auditable actor/system and timestamp.

### Operational acceptance
- Scanner vendor and processing region approved; DPA/subprocessor and retention reviewed.
- Staging project and test bucket exist in the intended region.
- Queue retry/dead-letter monitoring and alerting are configured.
- Maximum file size, supported formats, throughput and cost are load-tested.
- Backup/restore includes quarantine and final objects, metadata and audit history.
- Incident response includes safe handling of infected files and notification/escalation rules.

## Implementation sequence

1. Establish a staging Supabase project in the approved region and align migration history.
2. Choose and contractually approve a malware-scanning provider or self-hosted scanner. Do not guess the provider or incur a new subscription.
3. Add the server-side verification/scan state model and read-path fail-closed checks in staging.
4. Implement a server worker/Edge Function with idempotent transitions and provider adapter.
5. Add adversarial database, Storage and worker integration tests.
6. Add safe quarantine review, operational monitoring and retention.
7. Run restore drills and security review.
8. Only then deploy to production and backfill legacy files through a separately verified process.

## Explicitly not decided

- Scanner vendor or deployment model.
- Whether scanning is performed in a dedicated worker, Edge Function, or external isolated service.
- Whether quarantine is a separate bucket or a private namespace with separately proven policies.
- Production region, provider contract and data-processing terms.
- Whether legacy documents are bulk re-scanned or verified lazily on access.

These choices require staging, provider research and security testing. Do not fill the gaps with an unverified implementation shortcut.
