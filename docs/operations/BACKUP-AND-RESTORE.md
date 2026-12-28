# LegalOS Backup and Restore Runbook

**Status:** Encrypted local synthetic drill verified. Independent hosted backup, key custody, retention, provider restoration and recovery objectives remain open.

## 1. Why this is a release requirement

LegalOS stores legal matter records and private document bytes. A database backup alone is not a complete LegalOS backup:

- Supabase's database backup contains PostgreSQL data, but Storage object bytes are not included.
- The Supabase CLI `db dump` excludes Supabase-managed `auth` and `storage` schemas. Its default output is schema-only; roles and data require separate flags.
- A database restore can therefore restore document metadata and version rows while the actual files remain missing unless Storage objects are backed up separately.
- Supabase documents automated daily database backups for Pro, Team and Enterprise plans. Free projects should export data regularly and maintain off-site backups. Point-in-Time Recovery is a separately priced add-on for eligible paid projects.

LegalOS must not be considered production-ready for real client files until database and object backups are both configured, encrypted, access-controlled, monitored and successfully restored in a separate environment.

## 2. Current project snapshot

**Historical baseline — 18 December 2026:** the connected Supabase organisation was reported on the Free plan. A read-only data snapshot at that time recorded 2 Auth users, 1 firm, 1 matter, 0 documents, 0 document versions and 0 objects in `legal-documents`. The bucket was reported with a 50 MiB per-object limit and an allowlist covering PDF, Office documents, RTF, text/CSV, EML and common image formats. These counts and plan details are historical, not a current live inventory.

**Later synthetic-project verification — 28 December 2026:** the development handover records project ref `lxrairlqtdyfdoasuytw`, region `ap-northeast-1` (not Australia), PostgreSQL 17.12 and a hosted synthetic migration ledger through `20261228013551` (127 applied versions). The repository now contains 130 migration files through `20261228190000`; the three later versions are repository-only and have not been applied to the hosted project. The same handover records four legal document objects and zero managed-intake records during one read-only inspection. It does not establish that the older zero-document snapshot remains current, nor that backups exist. Recheck the live ledger, object count, bucket configuration, plan and quotas before any operation.

The current deployment has not been approved for real client data. No independent off-site Storage object backup, independent key custody, provider restoration or successful isolated hosted restore has been verified. The local encrypted restore drill and CI recovery tests are not substitutes for those controls.

The earlier Free-plan capacity notes below are planning references only. Supabase plan limits, upload caps, Storage quotas and backup/PITR entitlements change; confirm current commercial terms and dashboard settings before sizing or purchasing. Do not assume daily database backups or PITR are available.

## 3. Storage capacity and accepted document types

The current bucket accepts PDF, Word, Excel, PowerPoint, RTF, plain text, CSV, EML (`message/rfc822`), JPEG, PNG, TIFF and WebP. It does not currently accept arbitrary archives or video formats. Do not broaden the allowlist casually: archives and uncommon formats increase the need for server-side file inspection and malware quarantine.

The current 50 MiB object cap is a Free-plan ceiling, not a sensible long-term target for all law-firm evidence. Supabase documents a global per-file limit up to 500 GB on Pro/Team and custom Enterprise limits, but the firm must separately evaluate total storage quota, egress, object counts, backup costs, region and support commitments. Do not raise the limit or upgrade the plan without a documented workload and cost decision.

## 4. Required backup layers

### A. Database

Use the Supabase CLI, authenticated to the intended project. Store output only in an encrypted backup destination outside GitHub and outside the same Supabase project.

Example logical export (run from a trusted operator workstation with the Supabase CLI and Docker available):

```bash
supabase login
supabase link --project-ref lxrairlqtdyfdoasuytw

# Roles, schema and data are separate exports.
supabase db dump --linked --role-only -f roles.sql
supabase db dump --linked -f schema.sql
supabase db dump --linked --data-only --use-copy -f data.sql
```

The schema dump does not include data or custom roles by default. These commands do not export Supabase-managed Auth or Storage schemas. Never put database passwords, access tokens, service-role keys or raw client data in the repository.

For a paid plan, verify the actual dashboard backup schedule, retention window and restore availability rather than assuming a plan upgrade automatically satisfies LegalOS requirements. Consider PITR only after reviewing its additional compute and recurring costs.

### B. Storage object bytes

Back up every object in the private `legal-documents` bucket independently of the database.

The backup process must preserve:

- Exact bucket and object path (the document version rows reference these paths).
- Object bytes without transformation.
- Content type, cache-control and supported object metadata.
- Object size and a cryptographic digest calculated by the backup process.
- A manifest mapping object path to document ID, version ID, upload status, size, content type and digest.

Use a separate encrypted destination in a different failure domain and, where possible, a separate account/provider. Restrict access to named operators, require MFA, log reads/writes, and prevent routine application credentials from deleting backup copies. Keep backup retention and legal-hold rules consistent with the firm's obligations.

Do not assume database snapshots, `supabase db dump`, or a cloned project contain Storage object bytes. Supabase's documented project-clone workflow also requires Storage buckets and objects to be reconfigured/transferred separately.

### C. Configuration and recovery material

Maintain a separate, encrypted operator record for:

- Auth provider settings, redirect URLs, SMTP configuration and MFA recovery.
- Supabase project identifiers, region, bucket privacy/configuration and relevant quotas.
- Edge Function source/configuration, scheduled jobs and webhooks, if introduced.
- DNS/custom-domain and email configuration.
- Encryption key ownership, rotation and emergency access procedures.
- Exact application commit and migration version used for each backup.

Do not store secrets in this runbook or GitHub.

## 5. Suggested operating targets (must be approved by the firm)

These are proposed targets, not currently configured service guarantees:

| Item | Proposed target |
|---|---|
| Database export | At least daily; more frequent if acceptable RPO requires it |
| Storage object backup | Daily incremental/object-level backup, with a verified full baseline |
| Database retention | 35 daily points plus longer-term monthly points, subject to legal retention policy |
| Object retention | Same or longer than database retention; preserve held evidence |
| Backup encryption | In transit and at rest |
| Backup access | MFA, least privilege, audit log, separate credentials |
| Restore drill | Monthly in isolated staging; record duration and data loss |
| Recovery objectives | Firm must approve explicit RPO/RTO before production |

## 6. Restore procedure

Restore only into a separate, isolated recovery/staging project until the complete process has been validated.

1. Create/prepare an approved destination project in the required Australian region. Do not overwrite the live project.
2. Restore database roles, schema and data using the documented Supabase restore process for the selected Postgres version.
3. Recreate required Auth settings, redirect URLs, email provider configuration, API keys and project secrets. Auth and Storage managed schemas are not included in the ordinary CLI dump.
4. Recreate the private `legal-documents` bucket with the correct privacy and upload limits.
5. Restore object bytes to their exact original object paths. Do not make the bucket public.
6. Verify each restored object against the independent manifest digest and size.
7. Verify document/version rows, current-version pointers, upload states and storage paths.
8. Reapply or verify RLS policies, grants, SECURITY DEFINER search paths, triggers, Storage policies and all migrations.
9. Test sign-in, firm membership, ethical walls, document preview/download, uploads, version history, billing and client/matter relationships using test identities.
10. Record restore duration, missing objects, failed checks, data loss and remediation. Do not connect the restored environment to real clients until approved.

A database restore may cause downtime. Review the current Supabase restore workflow and confirm the selected restore point before proceeding.

## 7. Restore verification checklist

- [ ] Database dump completes and archive integrity is verified.
- [ ] Storage export includes every object and has a signed manifest.
- [ ] Database and Storage backups are encrypted and stored separately from the source project.
- [ ] Backup access is restricted and logged.
- [ ] Restore into a clean isolated project succeeds.
- [ ] All expected migrations and schema objects are present.
- [ ] All 34 public tables retain RLS.
- [ ] Storage bucket remains private and all object paths resolve.
- [ ] Object size and digest match the independent manifest.
- [ ] Restricted matter access is tested with multiple firm users.
- [ ] Document preview/download and version history work.
- [ ] Authentication and email flows work after reconfiguration.
- [ ] Recovery time and recovery point are measured and meet approved targets.
- [ ] Firm owner signs off the drill and remediation.

## 8. Release gate

Until this runbook is implemented and a restore drill is successful, LegalOS must be treated as a development system only. A database backup without Storage object backup is not an acceptable legal-document recovery plan.


## 9. Official references

- [Supabase database backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase CLI: `supabase db dump`](https://supabase.com/docs/reference/cli/supabase-db-dump)
- [Supabase backup and restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase restore to a new project](https://supabase.com/docs/guides/platform/clone-project)
- [Supabase Storage file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)
- [Supabase Storage object downloads and S3-compatible bulk access](https://supabase.com/docs/guides/storage/management/download-objects)
- [Supabase organization billing and included usage quotas](https://supabase.com/docs/guides/platform/billing-on-supabase)

## Offline object verification for step 6

Run this check on an isolated Linux recovery machine with Python 3.11 or newer. Verify the backup operator's manifest signature through the approved independent channel first. Mount the decrypted test export read-only, without nested mounts, and keep the manifest outside the bucket directory. Never commit manifests, restored bytes or verification logs.

```sh
python3 -B scripts/recovery/verify_restore.py "$MANIFEST" "$RESTORED_LEGAL_DOCUMENTS"
```

Use UTF-8 JSON Lines with one object per expected file. The inventory must cover all objects that were physically present, including pending and failed transfers. Exclude cleaned versions without objects. Reconcile those separately against the database.

| Field | Required value |
| --- | --- |
| bucket | legal-documents |
| firm_id, document_id, version_id | Canonical lowercase UUID strings |
| path | Exact bucket-relative object key beginning with firm UUID and document UUID as the first two directories |
| size | Nonnegative integer bytes |
| sha256 | Lowercase 64-character hex digest calculated independently during backup |
| content_type | Nonempty recorded media type |
| status | available, uploading or failed |

The command streams file bytes and holds the manifest index in memory. It emits aggregate JSON and reports missing or damaged records by line number. Exit 0 indicates a complete byte and path match. Exit 1 indicates missing, unexpected or damaged objects. Exit 2 means verification could not complete, including an empty or malformed inventory, links, special files or unreadable data. Stop the drill on any nonzero exit. Investigate in the isolated environment without exposing filenames or identifiers in shared logs.

This check does not create a backup, authenticate the manifest, compare Storage headers, scan for malware or prove recoverability. Retain the separate controls above. Run synthetic regression tests with `python3 -B -m unittest discover -s scripts/recovery`.

### Cross-check restored metadata

For a combined drill use an isolated, restored database with Storage metadata populated. Set PGHOST and PGDATABASE explicitly for the recovery cluster and use a full-read recovery role. Keep the catalog on a private encrypted volume outside the bucket. It contains sensitive identifiers and paths. Run from the repository root.

```sh
umask 077
PGOPTIONS='-c default_transaction_read_only=on -c row_security=off' \
  psql -XqAt -v ON_ERROR_STOP=1 -f scripts/recovery/restored_catalog.sql > "$CATALOG" &&
python3 -B scripts/recovery/verify_restore.py "$MANIFEST" "$RESTORED_LEGAL_DOCUMENTS" --catalog "$CATALOG"
```

The query reads one snapshot. PostgreSQL refuses a partial view if policies would filter rows. The combined check compares each object's version, document, firm, transfer status, size, media type and digest. It flags unlinked Storage rows, unavailable current pointers, inconsistent cleanup, missing available files and unfinished transfers without objects. Missing legacy digests and other incomplete metadata also cause a nonzero exit. Investigate expected exceptions individually without changing the independent manifest. A malformed or truncated catalog exits 2. The byte-only command cannot check database mappings.

This drill still needs an independently authenticated manifest and a matching recovery point. Compare headers and permissions separately. A reference to another available version of the same document can be structurally valid. Verify the intended current revision and record counts against a separate snapshot.

### Verify the intended revision

For new inventories, record the source document’s current_version_id on **every** object row at the same recovery point. Use the canonical UUID of the current available version, or JSON null when the document has no current version. Repeat the same value across all historical versions of that document. Protect the manifest independently before restoring. Never generate the expected pointers from the restored system.

Run the catalog query above and require pointer coverage during release checks.

```sh
python3 -B scripts/recovery/verify_restore.py "$MANIFEST" "$RESTORED_LEGAL_DOCUMENTS" --catalog "$CATALOG" --require-current
```

The strict check rejects missing pointers, conflicting entries, references outside the document’s available versions and an unexpected earlier revision. A mismatch is counted per affected object row. Older manifests without pointers still work without the flag but cannot verify intended revision selection. Documents without objects require a separate document-level inventory.

### Encrypted offline export and recovery rehearsal

Use Linux, Bash, GNU coreutils, tar, GnuPG with gpg-agent, Python 3.11+ and OpenSSL. Work in a private, isolated environment on encrypted storage. Only use a frozen, trusted export from a single recovery point. This tool does not connect to the provider, obtain credentials or snapshot a running database.

Prepare a directory with database/ containing a non-empty, consistent database backup, bucket/ containing the exact object tree, inventory.jsonl containing independently authenticated expected hashes and current pointers, and catalog.jsonl exported with restored_catalog.sql. Confirm origin and recovery timestamp separately. Reject links, unexpected files and unverifiable transfers. Use a separate high-entropy key from a secret manager, owned by the operator with mode 0400 or 0600 and formatted as 64 lowercase hexadecimal characters followed by a newline. Never commit it or store it alongside the backup. The drill generates an ephemeral test key.

```sh
bash scripts/recovery/archive.sh seal "$KEY_FILE" "$FROZEN_EXPORT" "$NEW_BACKUP"
bash scripts/recovery/archive.sh open "$KEY_FILE" "$NEW_BACKUP" "$NEW_PRIVATE_TAR"
```

Seal requires the strict verifier to pass first. Open publishes a new plaintext tar only after successful decryption, integrity verification and tar listing. Neither command overwrites its output. Only unpack trusted archives inside an isolated recovery environment with outbound integrations disabled. Restore the database separately, regenerate the catalog and rerun the strict verifier against an independently held manifest. Treat failed or interrupted runs as sensitive and inspect private temporary storage before reuse. Encryption alone cannot establish freshness, authenticity of the original inventory or that a database actually restores.

Run `bash tests/database/restore-drill.sh` with the database suite prerequisites. CI replays migrations, freezes a synthetic cluster and two document revisions and seals a combined archive. It tests unexpected bytes, links, overwrite attempts, a wrong key and truncation before restarting the recovered cluster. It checks owner visibility, denial for a restricted solicitor, another firm's owner and a suspended member, plus wrong bytes, wrong version and a stale current pointer.

Before any live rollout, agree the approved region, independently protected backup destination, backup schedule, immutable retention period, key recovery process, alert contacts and recovery objectives. Rehearse provider loss and measure actual data loss and restoration time. No automated off-site backup is enabled by this drill.

## Verified replica transport

After each successful frozen export, run the following under a dedicated backup identity with rclone configured for an approved independent destination. Use a private 0700 spool and the archive key format above.

```sh
bash scripts/recovery/replicate.sh "$KEY_FILE" "$FROZEN_EXPORT" "$SPOOL" vault:legalos/recovery
```

The job serialises on the spool, seals locally, uploads to a unique object and reads the entire ciphertext back before writing a local .verified receipt. Alert on failure, overdue receipts or low spool space. Budget for readback costs. Preserve unsuccessful attempts for investigation. Enforce independent retention and object locking at the destination. The client immutable flag alone cannot prevent deletion by other credentials. Test recovery with independently held keys. CI exercises a disposable local rclone alias. No schedule, provider destination or retention policy is active from this code alone.

## Independent readback after transfer

Run bash scripts/recovery/check-replica.sh "$SPOOL" "$DESTINATION" "$MAX_AGE_HOURS" with a dedicated spool per destination. Keep the local receipts separately protected. The check re-downloads the latest receipted ciphertext, rejects unexpected destinations, future dates, stale transfers and digest changes. It measures transfer age only. Monitor source snapshot age independently and rehearse decryption and full restoration.

For daily monitoring, install the legalos-replica-check service and timer from scripts/operations under /etc/systemd/system on the approved backup host. The legalos-backup user needs spool access, a read-only rclone profile and /opt/legalos. Set SPOOL, DESTINATION, MAX_AGE_HOURS and RCLONE_CONFIG in /etc/legalos/backup.env. Reload systemd, run the service once and verify failure alerts before enabling the timer. The timer checks existing copies. Trigger replicate.sh separately on successful export completion. No timers have been activated.
