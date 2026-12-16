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

## 8. Court dates and defence matter fields (IMPLEMENTED — no Lovable request needed)

Status: written by hand as `supabase/migrations/20261215200000_matter_events_and_defence_fields.sql` (the owner chose not to spend Lovable credits). Apply it to the Supabase project with the SQL editor or `supabase db push`. It needs the earlier ethical wall migration (`can_access_matter`). Reminders delivery (email/SMS) is still not built; see the last bullets below.


Why: the firm's dates currently live on a whiteboard. The calendar only shows task deadlines, so a missed court date is the biggest risk the software should remove. This supersedes the `matter_key_dates` idea in item 4 for defence work; keep one table, not two.

Request:
- `matter_events (id, firm_id, matter_id, kind ('mention','hearing','sentence','bail','trial','conference','filing_deadline','disclosure_due','other'), title text, starts_at timestamptz, ends_at timestamptz null, court text, location text, outcome text null, notes text, status ('scheduled','adjourned','completed','vacated') default 'scheduled', created_by uuid, created_at, updated_at)`. RLS: active firm members read; owners and solicitors write; respect matter ethical walls. Audit trigger like other tables. Index on `(firm_id, starts_at)`.
- `matters`: add `court text`, `charges text`, `bail_status text ('none','bail','remand','n/a')`, `legal_aid_status text ('none','applied','granted','refused')`, `legal_aid_reference text`, `disclosure_status text ('not_requested','requested','part_received','received')`, `next_event_id uuid null` (or derive from `matter_events`).
- `event_reminders (id, firm_id, event_id, user_id, remind_at timestamptz, channel ('email','sms','push'), sent_at null)` with defaults of 7 days, 1 day and morning-of, created automatically for the responsible member when an event is created.
- A scheduled job (Supabase cron or edge function) that sends due reminders. Provider decision needed: email (Resend or Postmark) and SMS (Twilio or similar); check Australian data-residency and privacy requirements before sending client details.
- Client appearance reminders: optional SMS or email to the client (name and date only, no charge detail) when the owner turns it on per matter.
- Frontend then adds: events on the calendar and the Today screen (red when within 48 hours), "Next date" in the matter header, a Dates tab on each matter, and a "matters with no future date" warning.


Update: the phone-reminder part of item 8 is done via a calendar feed (`20261215210000_calendar_feed.sql`). Only server-sent email/SMS reminders and client appearance reminders remain, and they need a provider.
