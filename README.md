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

## Planned next

Court dates and key dates, defence matter fields, reminders, mobile quick-add and document scanning. See `roadmap.md` and `BACKEND-REQUESTS.md`.

## Development

```sh
bun install
bun run dev      # local dev server
bun run test     # vitest
bun run build
```

Database changes go through Lovable, not hand-edited migrations (see `AGENTS.md`). Environment values live in `.env` (Supabase URL and public key only; never put a service-role key in the repo).
