# Disposable database tests

On Linux with Node 24 and PostgreSQL 17 (including pg_trgm and server binaries), run as an ordinary user from the repository root.

```sh
npm ci --prefix tests/database --ignore-scripts
export PATH="$(pg_config --bindir):$PATH"
bash tests/database/run.sh
```

The runner creates a temporary cluster with a private Unix socket and TCP disabled. No project URL, API key or existing database is required. Run the shell entry point only. Never apply the bootstrap or fixture SQL to a shared database.

The suite checks migration version uniqueness and replays each SQL file in its own transaction. It models auth.uid() using a session setting and simulates Auth users and Storage metadata. PostgreSQL executes the repository's real policies, functions and triggers. Two sessions check revocation by observing the blocking backend before commit. This does not exercise JWT validation, HTTP, object bytes, signed URLs or hosted Supabase defaults.

Use create_firm for provisioning. Direct administrative inserts into firms no longer provision folders. Existing firms are unchanged.

Additional checks cover optimistic task updates, idempotent billing and concurrent final payments, concurrent enquiry conversion and document upload/finalization. Failed-file recovery simulates the Storage service removing a synthetic metadata row. The test verifies that cleanup fails before removal, preserves the previous current version and emits exactly one activity record after retries.

CI also runs `node tests/database/history.mjs "$(git rev-parse origin/main)"` against the push or pull request base, using committed files. This compares Git objects, detects removed or backdated migrations and requires each new version in the handover. Align runner-assigned timestamps before publishing a migration. A matching Git history cannot prove live application. Compare the ordered version list from supabase_migrations.schema_migrations separately.

The register test rolls back 1,103 synthetic documents after checking page order and filtered counts. Task, checklist, time capture, adjournment, invoice creation/issue/payment, document creation, version reservation, checksum, finalization and upload failure tests observe a blocked writer during an uncommitted grant change and assert denial after commit. PostgreSQL statement timeouts bound these waits.

The definer allowlist records each signature, including overloads, by effective API role. Review the function body and intended audience before editing definers.json. Keep triggers and internal functions inaccessible through either API role. The suite checks search paths and CREATE privileges on public. It runs the public form and feed as anon without a user claim, including concurrent duplicate submissions, the last slot of the hourly limit, feed rotation and revocation. It also runs the read-only recovery catalog against a synthetic restore with missing and orphaned Storage metadata.

Billing checks also use two engagements for the same client, a paid invoice, two partially paid overdue invoices and a change from AUD to NZD with 10% tax. The owner sees both currencies. Restricting the AUD matter removes its collections, overdue balance, line items and payment totals from the solicitor's results.

Run `bash tests/database/restore-drill.sh` separately to exercise a cleanly stopped PostgreSQL cluster and a synthetic document bucket through the production offline catalog verifier. This uses the same dependencies plus Python 3.11 or later. See docs/operations/BACKUP-AND-RESTORE.md for the coverage limits and authenticated inventory requirements.
