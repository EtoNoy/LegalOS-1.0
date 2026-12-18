# Architecture decision: Supabase backend and enterprise document storage

**Status:** Accepted — current backend direction, subject to the review triggers below  
**Last reviewed:** 18 December 2026

## Decision

Keep Supabase as LegalOS's primary application backend for the foreseeable future. Do not undertake a wholesale backend rewrite solely because LegalOS intends to support large firms, many firms, or terabytes of documents.

Keep the database, authentication, authorisation and application metadata in Supabase/PostgreSQL. Treat binary document storage as a separately replaceable subsystem behind a LegalOS-owned storage adapter. Start with the existing private Supabase Storage implementation while the product is being developed and validated. Evaluate a dedicated S3-compatible object-storage provider for enterprise tiers when requirements justify it.

This is a staged architecture, not a claim that the current implementation is already enterprise-ready.

## Why Supabase remains suitable

- Supabase provides managed PostgreSQL rather than a proprietary database abstraction. PostgreSQL can support substantial relational workloads when schemas, indexes, connection pooling, query patterns, tenant isolation and operational practices are engineered correctly.
- Supabase provides authentication, row-level security, storage, signed URLs, resumable uploads and S3-compatible APIs in one platform.
- Supabase offers higher service tiers, read replicas, point-in-time recovery and custom Enterprise arrangements. Exact availability, limits, support terms and region must be checked against the contract selected by LegalOS.
- The application already relies extensively on Supabase Auth, Postgres RPCs, RLS and Storage. Replacing all of this now would add migration risk without solving a demonstrated scaling problem.

## Critical distinction: database versus object storage

Do not put document bytes in PostgreSQL rows or large bytea columns. Keep document metadata, permissions, relationships, audit records, version pointers and checksums in Postgres. Keep the actual PDFs, Word files, scans, images and other binary objects in private object storage.

A terabyte of document files does not mean LegalOS needs a terabyte-sized relational database. The two resources scale and are billed independently.

Supabase Storage currently documents S3-compatible access, resumable uploads and individual file uploads up to 500 GB on paid plans. The current published over-quota storage rate is approximately US$0.0213 per GB-month; egress beyond the included allowance is separately charged and can dominate costs for frequently downloaded matter files. Confirm current contract rates before quoting customers.

## The backup gap that must be addressed

Supabase database backups do not include the underlying objects stored through the Storage API. A database restore alone therefore cannot restore a document that was deleted from object storage after the backup point.

Before LegalOS is marketed as secure long-term legal document storage, it needs a separate object-storage protection plan:

1. Independent object backup or replication to a separate account or provider.
2. Versioning or immutable object retention appropriate to the firm's retention and legal-hold policies.
3. Tested restoration of both object bytes and the corresponding Postgres metadata.
4. Periodic inventory reconciliation to detect missing objects, orphaned objects and checksum mismatches.
5. Documented recovery objectives (RPO/RTO), retention schedules, deletion approval and incident procedures.
6. Monitoring for storage failures, quota restrictions, unusual deletion patterns and replication lag.

A backup is not proven until restore drills have been performed.

## Storage abstraction required in LegalOS

Introduce a provider-neutral interface for the following operations:

- create a private upload session (including resumable/multipart upload);
- verify object existence, size and checksum;
- finalise an immutable document version;
- issue a short-lived authorised download or preview URL;
- delete an eligible failed or expired upload;
- inspect object metadata and version identity;
- apply retention or legal-hold controls where the provider supports them;
- copy, replicate and restore an object.

The document-version database row should store a provider identifier, bucket/container identifier, opaque object key, provider version ID where available, byte size, MIME type, checksum algorithm/value, upload status and verification timestamps. Never expose raw object-store credentials to the browser. Continue to enforce LegalOS firm membership, client/matter access and ethical walls before issuing a short-lived URL.

The first adapter remains Supabase Storage. A later adapter can use Amazon S3 or another qualified object store without rewriting the document register, matter relationships or permissions model.

## Enterprise storage options

For a large-firm tier requiring stronger immutability, independent backups, extensive lifecycle controls or a contractual storage SLA, assess Amazon S3 in an Australian region (if the firm requires Australian residency) or another provider meeting the same requirements. AWS S3 Object Lock offers version-level WORM retention and legal holds, but it must be designed carefully: Object Lock requires versioning, compliance-mode retention cannot be bypassed, and retention settings cannot be treated as a substitute for legal advice or the firm's records policy.

Supabase Storage is a viable starting point and may remain sufficient for many firms. The enterprise storage provider should be selected based on verified requirements, not brand preference.

## Multi-tenant scaling principles

- Keep one logical firm/tenant boundary on every firm-owned record and enforce it in database policies and server functions.
- Test cross-firm isolation and matter ethical walls continuously, including bulk actions, search, signed URL issuance and background jobs.
- Use connection pooling and bounded queries; avoid loading entire firm datasets into browser memory.
- Use keyset pagination for large document registers and activity history.
- Add indexes from measured query plans, not speculative indexing.
- Introduce read replicas for read-heavy workloads only after measuring database bottlenecks and understanding replication lag.
- Consider dedicated projects or isolated deployments for exceptional enterprise tenants only when contractual isolation, residency, scale or custom configuration requires them. Do not create one project per ordinary firm by default.
- Partition very large tables only when measured row counts and query plans justify the operational complexity.
- Load-test with realistic tenant distributions, concurrent users, uploads, downloads, search and background work.

## Security and legal readiness gates

Supabase's platform certifications and encryption controls are useful vendor assurances, but they do not certify LegalOS itself or make every LegalOS configuration compliant. LegalOS remains responsible for its application authorisation, tenant isolation, audit trail, key management, data processing terms, incident response, retention and deletion controls, and vendor/subprocessor assessment.

Before real client data or enterprise sales:
- verify the actual project region and contractual data residency;
- obtain and review the relevant vendor DPA and security documentation;
- complete an application-level threat model and penetration test;
- enable and test MFA, leaked-password protection and suitable session controls;
- review every SECURITY DEFINER RPC and Storage policy;
- independently back up and restore object storage;
- implement malware scanning and safe content handling;
- implement configurable retention, legal hold and defensible deletion workflows;
- establish access logs, alerting, support and incident-response processes.

## When to change the storage provider

Do not migrate just because a firm stores 1 TB. Consider a separate object store when one or more measured or contractual conditions arise:

- enterprise customers require WORM/legal-hold controls or object-version semantics unavailable in the current Supabase Storage integration;
- independent object backups, replication or recovery controls cannot meet agreed recovery objectives;
- data residency, private networking, encryption-key ownership or contractual requirements demand another provider;
- egress, storage pricing, performance or throughput becomes materially less competitive;
- a large tenant needs dedicated storage isolation or custom lifecycle policies.

Any migration should be incremental: copy objects, verify checksums and metadata, dual-read or dual-write for a controlled period, reconcile counts and bytes, then switch reads. Never delete the old copy until a tested restore and rollback path exists.

## Current LegalOS status

The current repository implementation uses a private `legal-documents` Supabase bucket, immutable document-version rows, short-lived signed previews/downloads, TUS resumable uploads for larger files, firm/matter access checks and audit events. It currently limits each app upload to 50 MiB. This is an application limit, not a statement about the provider's total storage capacity.

The repository's own implementation notes identify unfinished work: malware scanning, OCR/content indexing, retention schedules, legal holds, automated disposition, firm quotas/usage reporting and verified Australian data residency. As verified on 18 December 2026, the connected Supabase project has 84 applied migrations and the repository contains the same 84 version prefixes. This parity is a point-in-time check, not a guarantee that future migrations are deployed.

**Current deployment facts (18 December 2026):** the connected project is `ACTIVE_HEALTHY`, running PostgreSQL 17.12, on the Free plan, and reports region `ap-northeast-1`. This is not an Australian region. Do not claim Australian data residency or use the project for real client data on the assumption of Australian hosting. Resolve jurisdiction, vendor terms and the target region before production use. A separate staging project/branch was not available for the 17 December migration batch; establish one before the next major batch. Leaked-password protection remains disabled and is unavailable on the current Free plan.

**Conclusion:** keep Supabase as the core for now. Build a replaceable storage boundary and the missing legal-document safeguards before promising enterprise-grade storage. Do not migrate platforms pre-emptively. Revisit this decision if measured performance, contractual isolation, residency, security controls, backup/recovery or total cost justify a change.
