# Backend requests for Lovable

Per `AGENTS.md`, schema and storage changes are made through Lovable, not by hand. Each item below is a ready-to-send request with the frontend work it unlocks. Nothing here is implemented yet.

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
- Replace the multi-write `recordInvoicePayment` with an RPC that locks the invoice and inserts the payment and status change in one transaction (already listed as an open risk in roadmap.md).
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
