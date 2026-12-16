# Backend requests and database implementation notes

Database changes are maintained as SQL migrations in `supabase/migrations/`. Apply each migration to the Supabase project before relying on its corresponding feature. The user has chosen to maintain migrations directly rather than spend Lovable credits.

## 1. Enquiry to client link (atomic conversion)

Current state: `convertEnquiryToClient` (src/lib/legalos/crm.functions.ts) records the link as an internal client note containing `[enquiry:<id>]`. It is idempotent per enquiry but is several separate writes, so a crash mid-way can leave an orphan client.

Request:
- Add `enquiries.client_id uuid` with a composite foreign key `(client_id, firm_id) references clients(id, firm_id)`; backfill nothing.
- Add `converted_at timestamptz` and `converted_by uuid` to `enquiries`.
- Add an RPC `convert_enquiry(_firm uuid, _enquiry uuid, _client uuid, _new_client jsonb, _matter jsonb)` that, in one transaction, locks the enquiry row, rejects if already converted, creates or verifies the client, optionally opens the matter (owner/solicitor only), sets `status='converted'`, `client_id`, `converted_at`, `converted_by`.
- Frontend then replaces the server function body with one `rpc` call and shows the linked client on converted enquiries.

## 2. Document storage

Current state: document records are metadata only; `documents.storage_path` is never set. The filing panel is a preview.

Request:
- Private storage bucket `firm-documents`; object path `<firm_id>/<document_id>/<version>-<filename>`.
- Storage policies on `storage.objects`: select/insert allowed when `bucket_id = 'firm-documents'` and `public.is_firm_member(((storage.foldername(name))[1])::uuid)`; delete owners only. No public access.
- Add to `documents`: `client_id uuid` (composite FK to clients), `description text`, `tags text[] default '{}'`, `size_bytes bigint`, `mime_type text`, `sha256 text`, `deleted_at timestamptz`.
- New table `document_versions (id, firm_id, document_id, version int, storage_path, size_bytes, sha256, uploaded_by, created_at)` with unique `(document_id, version)`, RLS as for documents, insert-only (no update/delete policy).
- New table `document_access_log (id, firm_id, document_id, user_id, action, created_at)` written on download/preview.
- Confirm the project region meets Australian data-residency requirements before real client files are uploaded.
- Frontend then implements upload with progress, per-file filing to client/matter/folder/category, versions, previews and signed-URL downloads.

## 3. Time recording and billing

Request:
- `time_entries (id, firm_id, matter_id, user_id, entry_date, minutes int, description, rate_cents, billable bool, invoice_id uuid null, created_at)` with RLS: members read/write own, owners and solicitors read all.
- `invoice_lines (id, firm_id, invoice_id, kind ('fee','disbursement'), description, quantity, unit_cents, time_entry_id null)`.
- Invoice payment entry is implemented in the application through `record_invoice_payment` in migration `20261216130000_atomic_invoice_payment_recording.sql`. The RPC checks active owner/solicitor role, locks the invoice row, recomputes recorded payments, rejects overpayments, inserts the payment and updates invoice status in one transaction. Direct authenticated insert/update/delete privileges on `payments` are revoked so the RPC is the only normal application write path and payment rows cannot be silently edited or deleted. `get_invoice_payment_totals` provides complete balances independently of the paginated payment list; the invoice detail loads its own payment history. Apply migrations `20261216130000_atomic_invoice_payment_recording.sql` and `20261216140000_invoice_payment_totals.sql` before using the workflow.
- This is an ordinary invoice ledger only. It does not receive, hold, reconcile or transfer client trust money. Trust accounting needs a separate design reviewed against the applicable state legal-profession rules.
- Trust accounting must not be built as ordinary tables. It needs a separate design reviewed against the applicable state legal-profession rules (trust ledgers, receipts, reconciliations, authorised signatories). Do not present any trust feature as compliant until reviewed.

## 4. Matter detail and key dates

Request:
- `matters`: add `description text`, `court_reference text`, `closed_on date`, `billing_type text`.
- `matter_parties (id, firm_id, matter_id, name, role ('client','opposing','related','witness','other'), contact jsonb)` so conflict searches cover opposing and related parties. The conflict check currently finds them only where names appear in titles or communications.
- `matter_key_dates (id, firm_id, matter_id, date, label, kind ('limitation','court','filing','settlement','other'), reminder_days int[], completed bool)`.
- `tasks`: add `priority text`, `recurrence jsonb`.

## 5. Client detail

Request: `clients` add `address jsonb`, `date_of_birth date`, `abn text`, `preferred_contact text`, `notes text`, `source text`, `identity_verified_on date`.

## 6. Conflict check log

Request: `conflict_checks (id, firm_id, term, run_by, run_at, result_counts jsonb, outcome ('clear','conflict','waiver'), note)` so firms can show a check was performed before acting.

## 7. Calendar and notifications

Request: `appointments` (title, start/end, location, matter_id, client_id, attendees) and `notifications` (user_id, kind, ref, read_at) with RLS per user. Email delivery and external calendars need a provider decision (Microsoft 365 or Google Workspace).

## 8. Court dates and defence matter fields (implemented)

The court-date workflow is implemented in the application. These are operational database requirements, not an outstanding Lovable request.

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
- Finalisation checks object existence before making a version available and updating the current-version pointer. Preview links expire after 60 seconds; document version history and activity are visible in the detail panel.
- Storage policies and version RPCs enforce active firm membership, uploader ownership for pending writes and matter ethical-wall access. See `DOCUMENT-STORAGE-IMPLEMENTATION.md` for the exact implementation boundary and migration list.
- Remaining: the initial document row and first version row are separate database operations, so a version-creation failure can leave a metadata-only record. Atomic creation should be added through the approved Lovable-managed database workflow (see `AGENTS.md`). Malware scanning, OCR, retention/legal holds, quota reporting and verified Australian data residency remain outstanding.
- Do not assume the repository migrations are applied to the live Supabase project. Verify storage policies and cross-firm/ethical-wall behaviour in a non-production project before real client files are used.
