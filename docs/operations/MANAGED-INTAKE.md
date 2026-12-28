# Managed intake rehearsal

Use only synthetic files on a private Linux host. This pilot covers one firm, one matter and one signed-in owner or solicitor per ledger. It does not change Document Centre uploads. The original folder structure is recorded locally only. Different paths become different documents even if the contents match. Keep the ledger encrypted at rest with the operator. Losing it or creating another plan can duplicate filings.

## Operator

Use a frozen, trusted source directory and an empty private working directory outside it. Accept simple ASCII names ending in lowercase .pdf, .txt or .csv up to 50 MiB. Symlink directories abort planning. Check exclusions before uploading. Run from the repository with a supported Python 3.

```sh
umask 077
python3 -B scripts/intake/managed.py plan --db "$LEDGER" --root "$INPUT" --project "$REF" --firm "$FIRM" --matter "$MATTER"
python3 -B scripts/intake/managed.py review --db "$LEDGER"
python3 -B scripts/intake/managed.py run --db "$LEDGER" --limit 100
python3 -B scripts/intake/managed.py status --db "$LEDGER"
```

For run, set INTAKE_PUBLIC_KEY to the project's publishable key and INTAKE_USER_FILE to an operator-owned 0600 file holding the current end-user access JWT. Never commit credentials or ledger data. Renew expired access as the same user. Repeat run after scanning to release clean documents. Each pass rotates attempted rows to the back. An interruption repeats at most the unfinished file under the same item ID. Individual HTTP uploads restart from byte zero. Exit 3 means outstanding items, including exclusions. Do not loop blindly. Review emits sensitive JSON lines with local paths and item IDs. Investigate retries, changed sources and blocked files privately. Check stale upload cleanup deadlines and worker capacity before increasing batch size. A filed document still needs indexing.

## Isolated scanner

On a separate hardened host, provision INTAKE_SERVICE_FILE with a private 0600 legacy service-role JWT for this synthetic project only. This key bypasses RLS. Never install it on the uploader. Restrict egress, secure the local ClamAV socket, refresh signatures, enable alerts on exceeded limits and encrypted contents, and validate stream, expanded archive and file limits with harmless fixtures. Stop on stale signatures. The worker trusts the daemon's verdict and does not verify signature age or validate PDF structure.

```sh
python3 -B scripts/intake/managed.py scan --project "$REF" --socket /run/clamav/clamd.ctl --limit 100
```

Workers claim across this project's managed imports. Each lease lasts five minutes with at most three attempts. Monitor individual output verdicts even on a successful process exit. Network and scanner failures leave documents unavailable. Investigate expired leases and failed scans before any manual remediation. Never change a verdict to force release. Test daemon outage, scanner test signatures, cleanup and access revocation end to end before enabling scheduled operation. Browser uploads still need a separate rollout of mandatory verification. No hosted scanner has been provisioned.
