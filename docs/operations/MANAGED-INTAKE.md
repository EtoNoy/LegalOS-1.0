# Managed intake rehearsal

The synthetic project has migrations through 20261229001500. Use the updated client, which accepts a null recorded checksum for a pending upload and waits during scanning. Never overwrite a scanning object.

Use only synthetic files on a private Linux host. This pilot covers one firm, one matter and one signed-in owner or solicitor per ledger. Document Centre uses the same scanner queue for enrolled firms. The original folder structure is recorded locally only. Different paths become different documents even if the contents match. Keep the ledger encrypted at rest with the operator. Losing it or creating another plan can duplicate filings.

## Mandatory browser quarantine

Migration 20261229001500 provides a per-firm release gate. The connected synthetic firm was enrolled by the database administrator after checking for unfinished uploads. On another project, verify the migration and deploy the updated app and scanner first. Before any uploads, an administrator must insert the confirmed firm ID into private.quarantine_firms(firm). Existing available versions are outside this rollout. Never remove enrolment to work around a scanner outage.

The scanner accepts the browser MIME types, including Office, image, RTF and email. Format checks are preliminary. The complete stream must receive a clean verdict. After a checksum is recorded, use **Check and release** in version history as the original uploader. Release checks access, destination, version order, stored object ID and digest. Until then the previous available version remains current. An interrupted upload without a checksum uses the existing resume flow. Do not re-upload held bytes.

Run scripts/operations/quarantine-health.sql as an administrator. Investigate any investigate_release or integrity_review count immediately. Overdue jobs have waited ten minutes past their due time. Check the scanner service and signature freshness before taking more files. Blocked and exhausted items require investigation. An empty queue does not prove worker readiness. Check the scanner service logs and use a synthetic canary before scaling.

## Operator

Use a frozen, trusted source directory and an empty private working directory outside it. Accept simple ASCII names ending in lowercase .pdf, .txt or .csv up to 50 MiB. Symlink directories abort planning. Check exclusions before uploading. Run from the repository with a supported Python 3.

```sh
umask 077
python3 -B scripts/intake/managed.py plan --db "$LEDGER" --root "$INPUT" --project "$REF" --firm "$FIRM" --matter "$MATTER"
python3 -B scripts/intake/managed.py review --db "$LEDGER"
python3 -B scripts/intake/managed.py audit --db "$LEDGER" --expected "$EXPECTED"
python3 -B scripts/intake/managed.py run --db "$LEDGER" --limit 100
python3 -B scripts/intake/managed.py status --db "$LEDGER"
```

Set EXPECTED to the full original file count (1–15,000). Audit reads the frozen source and ledger without credentials or network access. Exit 3 means the count, files or content checks did not match. Resolve additions, missing files, changes, exclusions, unreadable files and format mismatches before uploading. Repeated content is counted and retained because separate filings may matter. The total byte count includes repeated and previously attempted files. Budget additional capacity for scanner downloads, verification, indexing and retries. A successful audit does not establish available hosting quota or a clean scan.

For run and verify, set INTAKE_PUBLIC_KEY to the project's sb_publishable_ key and INTAKE_USER_FILE to an operator-owned 0600 file holding the current end-user access JWT. Credential files must be regular files owned by the service user, have one hard link, have no group/other permissions and contain 1–4096 bytes; the worker opens them with no-follow semantics and fails closed if the platform cannot provide that protection. Never commit credentials or ledger data. The client rejects expired JWTs, swapped roles and mismatched project claims locally before making requests. Supabase remains responsible for authentication. Renew expired access as the same user. Repeat run after scanning to release clean documents. Each pass rotates attempted rows to the back. An interruption repeats at most the unfinished file under the same item ID. Individual HTTP uploads restart from byte zero. Exit 3 means outstanding items, including exclusions. Do not loop blindly. Review emits sensitive JSON lines with local paths and item IDs. Investigate retries, changed sources and blocked files privately. Check stale upload cleanup deadlines and worker capacity before increasing batch size. A filed document still needs indexing.

## Isolated scanner

On a separate hardened host, provision INTAKE_SERVICE_FILE with a private 0600 legacy service-role JWT for this synthetic project only. This key bypasses RLS. Never install it on the uploader. Restrict egress, secure the local ClamAV socket, refresh signatures, enable alerts on exceeded limits and encrypted contents, and validate stream, expanded archive and file limits with harmless fixtures. Stop on stale signatures. The worker checks the reported signature timestamp before claiming work and every minute thereafter. It still trusts the daemon and does not validate PDF structure.

```sh
export TZ=UTC
python3 -B scripts/intake/managed.py check-scanner --socket /run/clamav/clamd.ctl
python3 -B scripts/intake/managed.py scan --project "$REF" --socket /run/clamav/clamd.ctl --limit 100
```

Run clamd in UTC too. The local check needs no database credentials. It checks freshness, a benign stream and the harmless EICAR antivirus test string. Expect EICAR alerts in the daemon logs. The worker repeats these checks before the first claim and at least once per minute while claiming. A failed check stops new claims.

To exercise an installed daemon without contacting Supabase, run `TZ=UTC python3 -B scripts/intake/daemon_drill.py --socket /run/clamav/clamd.ctl --count 15000`. This uses small synthetic text files and simulated Storage. It also checks the controls after the batch.

Workers claim across this project's managed imports and quarantined browser versions. Each lease lasts five minutes with at most three attempts. Storage writes are fenced by the scanner state: an in-flight policy check holds a shared intake-row lock, and a claim takes an update lock before changing the item to `scanning`. Expired scanning leases with remaining attempts can be reclaimed with a new token. Migration 20261228233000 reports an expired third attempt as an error to the uploader so the ledger blocks it for review. The object stays locked. Stale workers cannot finish. The legal-documents bucket INSERT policy permits only standard SDK uploads and authenticated TUS create/part operations. Signed upload URL creation is blocked because the later bearer upload bypasses RLS. The UPDATE policy permits only standard upload/upsert and explicit object-update operations; move and copy operations are excluded. The app's standard and TUS upload paths remain supported, but enrolled browser uploads require a clean verdict. Before deployment, allow any signed upload URLs issued under the old policy to expire; this policy cannot revoke an already-issued bearer URL individually. Verify the target Storage version exposes the operation-aware helper and documented operation names. The claim moves the item into a scanning state. Storage INSERT/UPDATE policies take a shared lock on its intake row, while the claim takes an update lock: any already-running write must finish before scanning starts, and later writes are blocked while scanning, after an error, and after a clean verdict. Enrolled browser versions get a queue row in the reservation transaction. An expired scanning lease can be reclaimed with a new lease token; an older worker cannot finish against the replacement token. Exit 4 signals one or more non-clean verdicts. Monitor failures and individual verdicts. Network and scanner failures leave documents unavailable. Investigate expired leases and failed scans before any manual remediation. Never change a verdict to force release. Test daemon outage, scanner test signatures, cleanup and access revocation end to end before enabling scheduled operation. The synthetic firm is enrolled. Its hosted scanner is still outstanding.

## Supervised pilot and readback

The templates under scripts/operations assume a trusted checkout in /opt/legalos. Provision the dedicated legalos-scan user with socket access, a separately owned private working directory and a token file owned by that user. Set PROJECT_REF and INTAKE_SERVICE_FILE (path only) in /etc/legalos/scanner.env. Use UTC on both hosts and the C locale for ClamAV. Unknown, future or over 48-hour-old VERSION dates stop claims. Confirm signature refresh and alerts first. Install the service and timer under /etc/systemd/system, reload systemd and test a single service invocation before enabling legalos-scan.timer. It polls one minute after completion. Stop the timer on repeated failures.

Begin with a single synthetic file in a dedicated matter. Then use separate ledgers for larger batches, checking project quota, transfer costs, worker capacity, pending uploads and cleanup intervals first. Keep the source unchanged. After run reports all filed, use the original end-user credentials for read-only verification.

```sh
python3 -B scripts/intake/managed.py verify --db "$LEDGER" --expected 15000
```

Use the actual planned count for smaller batches. Verification requires distinct published versions, checks the current matter and document before and after downloading each object, and compares length and SHA-256. Budget four GETs per item and full download egress. Verification defaults to one worker. After checking memory and service capacity, use --workers 2 through --workers 4 to overlap readbacks. A failure stops new batches after any outstanding requests complete. Verification restarts from the beginning. These are individual checks over time, not a simultaneous snapshot. Verify indexing separately.

For a local rehearsal with clamd on PATH, run python3 -B scripts/intake/daemon_drill.py --count 15000. This creates a temporary daemon with only a harmless marker signature and bypasses the production freshness check. Storage and database requests are simulated. Never use the drill daemon to clear live files.

## Reload protection in the Document Centre

Use **Check all files** to check local sizes and formats before uploading. Search by filename or review flagged files. Show all files to enable uploading. These checks cannot detect malware. New encrypted saves use bounded groups. Confirmed file bytes are removed with the completion marker in one transaction. Interrupted saves attempt immediate cleanup and expired entries remain subject to the existing purge.

The browser filing queue is separate from managed intake. On a trusted device, select files and a filing destination, then choose **Save queue for reload** before uploading. Wait for the saved confirmation. This freezes the filing details and stores an encrypted copy of each file in IndexedDB. Select **Restore filing queue** in Documents after a reload, review the destination and choose **Resume filing**. No files are submitted during restoration. To change the destination, unlock the queue first. Pending versions remain bound to their original filing details.

- One saved queue per signed-in account and firm in the tab. Maximum 256 MiB of source data, subject to available browser storage. Use smaller batches on memory-constrained devices. For large supervised jobs use the operator ledger.
- Requires a secure browser context with Web Crypto, Web Locks, session storage and IndexedDB. Each packet uses AES-GCM with a random nonce and authenticated scope, queue, expiry and packet name. The tab's session storage holds the key. This does not protect against malicious same-origin scripts or another person using the open session. Browser session restoration or tab duplication can copy session storage.
- The key is removed on sign-out, discard or successful completion. Access expires after 12 hours. Expired packets are swept when Documents opens. Storage eviction or closing the tab can prevent recovery. Keep originals until filing is confirmed.
- Confirmed entries are skipped. Acknowledged uploads retain their version and digest, so confirmation can be retried. A partial transfer may restart. If creation or a Storage response was interrupted, check the register and upload status before removing protection or filing again. An uncertain creation is blocked from automatic replay.
- The tab must remain open for transfers. Local queue recovery and server quarantine are independent.

CI runs LEGALOS_SCALE_TEST=1 node tests/browser/filing-reload.cjs using a locally served synthetic module in Chromium with all requests intercepted. It exercises storage and recovery without a hosted account.

## Continuous scanner and bounded transfers

The existing one-shot timer remains available. For continuous polling use scripts/operations/legalos-scanner.service on the isolated scanner host instead. Stop and disable legalos-scan.timer first and let its active service finish. Use the same paths, socket, environment file, permissions and UTC configuration described above. Install the new unit, reload systemd, then start legalos-scanner.service. Watch the journal and the administrative quarantine health query. Enable at boot only after a successful synthetic canary. The worker drains available jobs, backs off from 2 to 30 seconds when idle and rechecks signature freshness and control verdicts before claiming work after a minute. Monitor repeated restarts, held verdicts, overdue jobs and missing readiness messages. A failed control stops the process. After repeated failures, investigate, correct the cause and reset the unit failure state before restarting. SIGTERM allows an active claim to finish. Keep quarantine enforced during outages.

On the separate uploader host run the existing plan, review and audit commands. Start with a dedicated one-file ledger. After verifying the result and approving the target and capacity, use a fresh ledger for the larger transfer. The following command can upload **all** files in that ledger.

```sh
python3 -B scripts/intake/managed.py transfer --db "$LEDGER" --expected "$EXPECTED"
```

The command locks and audits the ledger. On a fresh plan it uploads one file, waits for the independent scanner, finalises it and verifies its downloaded bytes before admitting batches of up to 100. It waits for each batch to clear and verifies the whole ledger on completion. With a previously started ledger it handles waiting rows first. Ten checks without filing progress stop the run. For an expired session refresh the uploader file and rerun the same command. For a retry state review the ledger and use the original controlled run procedure after fixing the fault. Investigate blocked files and checksum failures. Never use a fresh ledger to retry an uncertain upload. The command does not release pending browser uploads.

The installed-daemon drill uses this same batch loop with simulated Storage and a real ClamAV socket. It also repeats readback with four workers. The drill does not test network performance, database policies or live credentials.

## Estimating a transfer before connecting

Run the local audit first. For an intact plan, source_bytes is the sum of file sizes and planned_download_bytes allows for one scanner download, one verification download and an extra canary readback for a multi-file batch. It budgets the largest file for the canary. Neither number includes retries, provider traffic, database requests, later downloads, OCR, indexing, copies or backups. A 15,000-file import averaging 1 MB is about 15 GB stored and 30 GB downloaded on the first pass. Check existing project usage and the billing dashboard.

Use the following form to refuse a plan over a chosen source size before making network requests. The example ceiling is one decimal GB. This is a source-size limit, not a spending cap.

```sh
python3 -B scripts/intake/managed.py transfer --db "$LEDGER" --expected "$EXPECTED" --max-source-bytes 1000000000
```

The scanner should stay on for automatic processing. The uploader can be a separate existing trusted Linux computer, online only during bulk transfer and verification. Start with a one-file synthetic ledger. Keep service credentials off the uploader, website and developer chat. Confirm current pricing, region and spending controls before starting a larger batch.
