# LegalOS

Practice management software for a solo criminal defence firm (Frontline Lawyers), with the aim of making it usable by other small firms later.

Built with [Lovable](https://lovable.dev), TanStack Start, Supabase (auth, Postgres with row-level security, private storage) and Tailwind.

## What it does today

- Today screen: court dates, urgent enquiries, tasks due and overdue, enquiries waiting for a reply, matters with no next date
- Court dates, People on a matter, defence checklists, printable court list, phone reminders via a private calendar link, Quick add (including phone scans), opt-in website enquiry form
- CRM: enquiry pipeline, conflict and duplicate warnings, enquiry-to-client conversion
- Clients, matters, tasks, communications log, calendar of task deadlines
- Document centre with private storage and immutable versions
- Invoices and payments (owners and solicitors only), audit history, ethical walls

Reputation, Client Portal and Analytics are sample-data previews. They are hidden from the firm navigation and only show on their own sample routes.

## Not safe for real client data yet

See `SECURITY-REVIEW.md`. The migrations and row-level security policies still need to be run and tested against a test Supabase project, and the project region must be confirmed as Australian before any real client information is entered.

## Current development priorities

The core practice workflows are in place. Current development is focused on making the Document Centre dependable at scale: document integrity, retrieval, search, upload recovery, auditability and security verification. OCR and full-text document-content search are not yet implemented. See `DOCUMENT-CENTRE-DESIGN.md`, `DOCUMENT-STORAGE-IMPLEMENTATION.md` and `SECURITY-REVIEW.md` for scope and outstanding requirements.

## Development

```sh
bun install
bun run dev      # local dev server
bun run test     # vitest
bun run build
```

GitHub is the source of truth for application code and forward-only Supabase migrations. Review and apply migrations to a non-production Supabase project first; a committed migration is not evidence that it has been applied. Follow `AGENTS.md` for schema, generated types, security and testing rules. Environment values live in `.env` (Supabase URL and public key only; never put a service-role key in the repo).


## Invoice payment request idempotency

The payment-recording workflow now accepts a firm-scoped idempotency key. A unique partial index and transaction-scoped advisory lock serialize repeated submissions. If a browser retries the same payment after an uncertain network response, the database returns the original payment ID instead of creating another ledger entry. Reusing a key with different invoice, amount, method or payment date is rejected. The browser retains a key per invoice across retries and discards it when the payment details change. This protects application-level retries; it does not replace reconciliation against the firm's bank records.
