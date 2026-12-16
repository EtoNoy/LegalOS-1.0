# Backend requests and database implementation notes

Database changes are maintained as SQL migrations in `supabase/migrations/`. Apply each migration to the Supabase project before relying on its corresponding feature. The user has chosen to maintain migrations directly rather than spend Lovable credits.

## 1. Enquiry to client link (atomic conversion)

Current state: `convertEnquiryToClient` (src/lib/legalos/crm.functions.ts) records the link as an internal client note containing `[enquiry:<id>]`. It is idempotent per enquiry but is several separate writes, so a crash mid-way can leave an orphan client.

Request:
- Add `enquiries.client_id uuid` with a composite foreign key `(client_id, firm_id) references clients(id, firm_id)`; backfill nothing.
- Add `converted_at timestamptz` and `converted_by uuid` to `enquiries`.
- Add an RPC `convert_enquiry(_firm uuid, _enquiry uuid, _client uuid, _new_client jsonb, _matter jsonb)` that, in one transaction, locks the enquiry row, rejects if already converted, creates or verifies the client, optionally opens the matter (owner/solicitor only), sets `status='converted'`, `client_id`, `converted_at`, `converted_by`.
- Frontend then replaces the server function body with one `rpc` call and shows the linked client on converted enquiries.

## 2. Document storage (implemented with remaining gaps)

Current implementation:
- Private Supabase Storage bucket: `legal-documents`; files are never publicly readable.
- `documents` stores the logical filing record, including client, matter, folder, category, description, tags and workflow status.
- `document_versions` stores immutable revisions. Each upload gets a unique storage path; finalisation makes the uploaded version available and updates the current-version pointer.
- Initial filing uses `create_document_with_initial_version` to create the logical document and first pending version in one database transaction. If either operation fails, both records roll back.
- Uploads are limited to 50 MiB and an extension/MIME allowlist. Files up to 6 MiB use standard upload; larger files use TUS resumable uploads with confirmed progress and browser-local resume state.
- Version history, document activity, short-lived signed previews (60 seconds) and authorised downloads are implemented.
- Version-aware storage policies resolve every object against `document_versions`: only available versions can be read, only the initiating uploader can create or continue a pending upload, and failed-file cleanup is limited to that uploader. Firm membership and matter ethical-wall access are checked at the storage boundary.

Required migrations for the current document workflow:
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

Remaining work:
- Malware scanning and file-content validation before a file becomes available.
- OCR and searchable document contents; current search covers document metadata, tags and related client/matter details, not the text inside files.
- Retention schedules, legal holds, automatic deletion/disposition and firm-configurable storage quotas.
- Verified Australian data residency, backup and recovery arrangements.
- Recovery and reconciliation for expired TUS sessions and abandoned pending uploads.

The migration files being committed does not mean they have been applied to the connected Supabase project. Confirm the live schema, bucket and policies before real client documents are uploaded. See `DOCUMENT-STORAGE-IMPLEMENTATION.md` for the detailed implementation boundaries and pre-production checks.

## 3. Time recording and billing

Request:
- `time_entries (id, firm_id, matter_id, user_id, entry_date, minutes int, description, rate_cents, billable bool, invoice_id uuid null, created_at)` with RLS: members read/write own, owners and solicitors read all.
- `invoice_lines (id, firm_id, invoice_id, kind ('fee','disbursement'), description, quantity, unit_cents, time_entry_id null)`.
- Invoice payment entry is implemented in the application through `record_invoice_payment` in migration `20261216130000_atomic_invoice_payment_recording.sql`. The RPC checks active owner/solicitor role, locks the invoice row, recomputes recorded payments, rejects overpayments, inserts the payment and updates invoice status in one transaction. Direct authenticated insert/update/delete privileges on `payments` are revoked so the RPC is the only normal application write path and payment rows cannot be silently edited or deleted. `get_invoice_payment_totals` provides complete balances independently of the paginated payment list; the invoice detail loads its own payment history. Apply migrations `20261216130000_atomic_invoice_payment_recording.sql` and `20261216140000_invoice_payment_totals.sql` before using the workflow.
- This is an ordinary invoice ledger only. It does not receive, hold, reconcile or transfer client trust money. Trust accounting needs a separate design reviewed against the applicable state legal-profession rules.
- Trust accounting must not be built as ordinary tables. It needs a separate design reviewed against the applicable state legal-profession rules (trust ledgers, receipts, reconciliations, authorised signatories). Do not present any trust feature as compliant until reviewed.

## 4. Matter detail and key dates

Remaining schema work:
- `matters`: add `description text`, `court_reference text`, `closed_on date`, `billing_type text` where product design confirms the fields are needed.
- `matter_parties` is implemented, with a People tab for co-accused, witnesses, complainants, prosecutors, police and experts. Confirm conflict-check coverage against these parties as part of the security test plan.
- `matter_key_dates (id, firm_id, matter_id, date, label, kind ('limitation','court','filing','settlement','other'), reminder_days int[], completed bool)`.
- `tasks`: add `priority text`, `recurrence jsonb`.

## 5. Client detail

Request: `clients` add `address jsonb`, `date_of_birth date`, `abn text`, `preferred_contact text`, `notes text`, `source text`, `identity_verified_on date`.

## 6. Conflict check log

Request: `conflict_checks (id, firm_id, term, run_by, run_at, result_counts jsonb, outcome ('clear','conflict','waiver'), note)` so firms can show a check was performed before acting.

## 7. Calendar and notifications

Request: `appointments` (title, start/end, location, matter_id, client_id, attendees) and `notifications` (user_id, kind, ref, read_at) with RLS per user. Email delivery and external calendars need a provider decision (Microsoft 365 or Google Workspace).

## 8. Court dates and defence matter fields (implemented)

The court-date workflow is implemented in the application. These are operational database requirements, not outstanding schema requests.

### Implemented behaviour
- `matter_events` stores mentions, hearings, sentence, bail, trial, conference, filing deadlines and disclosure deadlines, with start/end times, court, location, notes, outcome and status.
- The matter Dates tab supports adding, editing, adjournment (preserving the old date), recording outcomes and vacating dates.
- Court events appear in the firm calendar and Today screen. A private per-user ICS feed provides phone-calendar reminders (one week, one day and two hours before).
- Today has a separate paginated queue for every past event still marked `scheduled`. It is not limited to the normal calendar's 14-day lookback. Each item opens its matter directly on the Dates tab.
- A matter without any future scheduled event is found by `get_matters_without_future_date`, a single SQL anti-join that runs as the caller and preserves matter/event RLS and ethical walls. This replaces the earlier capped comparison (500 matters / 2,000 events).
- The calendar flags possible overlapping scheduled court appearances when the same matter-responsible member has colliding recorded times. It only uses explicit end times or exact start-time collisions; it is a prompt to verify attendance, not proof that the responsible member is attending.
- A scheduled event cannot be marked completed without a non-empty outcome. This is checked in the UI, server function and database trigger.

### Required migrations
Apply in timestamp order after the earlier matter/ethical-wall schema:
1. `20261215200000_matter_events_and_defence_fields.sql`
2. `20261215210000_calendar_feed.sql`
3. `20261215220000_matter_parties_and_public_enquiries.sql`
4. `20261216100000_atomic_matter_event_adjournment.sql`
5. `20261216150000_matters_without_future_date_rpc.sql`
6. `20261216160000_require_court_outcome.sql`

The migration files being committed does not mean they have been applied to the connected Supabase project. Verify them in a non-production project first, then test with owner, solicitor and staff accounts, including restricted matters.

### Remaining work and limitations
- LegalOS does not yet send its own email, SMS or push reminders. The ICS feed relies on the user's calendar application's reminder behaviour.
- Client appearance reminders are not implemented.
- Firm calendar events now use exact-count, stable 100-row pagination and can load beyond the former 500-row cap. Today fetches the nearest future events separately from the all-history unresolved-past queue.
- Per-matter date history now uses exact-count pagination, loading the 100 most recent records first and allowing older history to be loaded progressively.
- Conflict detection uses the matter's responsible member because the event model does not yet store the actual attending lawyer or team. Treat every warning as a possible conflict requiring confirmation.


## 9. Document storage lifecycle (implemented with remaining gaps)

- Private bucket: `legal-documents`; document metadata is stored separately from immutable `document_versions`.
- Uploads are limited to 50 MiB and an allowlist of document/image formats. Files up to 6 MiB use standard storage upload; larger files use TUS resumable upload with confirmed progress and browser-local resume state.
- Finalisation checks object existence before making a version available and updating the current-version pointer. The logical document row lock serializes competing completions, and a stale earlier upload cannot demote a later version that has already become current. Preview links expire after 60 seconds; document version history and activity are visible in the detail panel.
- Failed-upload cleanup removes the private object, then uses one transactional RPC to mark the version cleaned and append its audit event. Retries are idempotent; the cleanup timestamp is explicitly ensured by migration `20261216220000_atomic_failed_document_cleanup.sql`. The version history also exposes a repair action when an older cleanup timestamp exists but its audit event may not have been recorded.
- Storage policies and version RPCs enforce active firm membership, uploader ownership for pending writes and matter ethical-wall access. The privileged download-audit RPC independently checks access to the parent document before writing an audit event. See `DOCUMENT-STORAGE-IMPLEMENTATION.md` for the exact implementation boundary and migration list.
- Initial document filing and first-version creation are now atomic through `create_document_with_initial_version`. Malware scanning, OCR, retention/legal holds, quota reporting and verified Australian data residency remain outstanding.
- Do not assume the repository migrations are applied to the live Supabase project. Verify storage policies and cross-firm/ethical-wall behaviour in a non-production project before real client files are used.


## Atomic enquiry-to-client conversion

Apply `supabase/migrations/20261217190000_atomic_enquiry_conversion.sql` before deploying the matching application change. The migration adds `enquiries.client_id` with a composite foreign key to `clients(id, firm_id)`, backfills only unambiguous legacy conversion-note links, and installs `convert_enquiry_to_client`.

The RPC is SECURITY DEFINER but validates the authenticated caller and active firm membership, locks the enquiry row, rejects declined enquiries, verifies linked clients belong to the same firm, and requires owner/solicitor permission when creating a matter. Client creation/linking, the internal conversion note, optional matter creation, and converted status/client relationship update commit or roll back together. The enquiry row lock makes retries idempotent. The function is executable only by authenticated users. Verify the migration on a non-production Supabase project and test concurrent retries, cross-firm client IDs, staff matter-creation attempts, and rollback on each failure path before production use.
