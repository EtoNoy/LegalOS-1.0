# LegalOS

**LegalOS — The operating system for modern legal practice.**

LegalOS is an all-in-one practice-management system being developed for Australian law firms with 1–3 practising lawyers. It is designed to make the essential work of a small practice—clients and enquiries, matters, documents, tasks, calendar, correspondence, time and billing—clear, organised and efficient. Frontline Lawyers is the initial workflow-validation environment.

Built with React, TypeScript, TanStack Start, Tailwind CSS and Supabase (PostgreSQL, Auth, RLS and private Storage). The project is connected to Lovable, while GitHub remains the source of truth for application code and database migrations.

## Continue development

To resume work in a fresh AI session, open this repository with GitHub/Codex access and say **Continue with LegalOS**. The agent must follow [CONTINUE-LEGALOS.md](CONTINUE-LEGALOS.md): inspect the actual code and live backend, select the next justified task, implement and verify it, then update the development handover and commit the result. Chat history is not the source of truth.

## Product documentation

Start with the [documentation index](docs/README.md).

- [Master product vision](docs/vision/LEGALOS-MASTER-VISION.md) — stable strategic reference.
- [Product blueprint](docs/PRODUCT-BLUEPRINT.md) — product structure, workflows and requirements.
- [Development roadmap](docs/DEVELOPMENT-ROADMAP.md) — priorities and delivery gates.
- [Architecture](docs/ARCHITECTURE.md) — current stack, data boundaries and planned services.
- [Development handover](docs/DEVELOPMENT-HANDOVER.md) — current verified repository, CI and Supabase state.
- [Agent instructions](AGENTS.md) and [Claude Code entry point](CLAUDE.md).

## Current capabilities

The repository contains working foundations for:
- Today/dashboard workflows, court dates, tasks, enquiries and follow-ups.
- CRM enquiry pipeline, client and matter records.
- Matter workspaces, related people, events and defence-related fields.
- Document Centre with private storage, immutable versions, resumable upload foundations, signed previews/downloads, filing folders, metadata search, pagination and activity.
- Communications/activity records.
- Matter time capture and audited corrections.
- Draft invoices, invoice items and idempotent payment recording.
- Firm settings, personal preferences, membership roles and audit foundations.
- Quick Add workflows for new enquiries, clients, matters, tasks, dates/deadlines, time, communications, document scans and draft invoices.
- [Small-firm usability test](docs/SMALL-FIRM-USABILITY-TEST.md) — a practical synthetic-data test script for 1–3 lawyer firms.

Some areas remain sample-data previews or incomplete. Consult the handover and roadmap before treating any capability as complete or production-ready.

## Important production warning

**Do not treat the current connected environment as approved for unrestricted real client or matter data.**

The latest connected-project snapshot and exact migration ledger are recorded in the [Development Handover](docs/DEVELOPMENT-HANDOVER.md); verify the live project before relying on any snapshot. Its reported region is `ap-northeast-1`, not Australia. Australian data residency and contractual processing requirements have not been resolved. The Document Centre also has important remaining operational work, including malware scanning, OCR/content indexing, server-verified integrity, retention/legal holds and independently tested object backup/restore. Cross-firm and matter ethical-wall controls require continued adversarial testing and independent security review.

See [Development Handover](docs/DEVELOPMENT-HANDOVER.md) and [Security Review](SECURITY-REVIEW.md) before using sensitive data.

## Technology and development

- Runtime/tooling: Bun.
- Application: React + TypeScript + TanStack Start.
- Build: Vite.
- Database/Auth/Storage: Supabase.
- Tests: Vitest.
- CI: GitHub Actions covers application checks, migration history, isolated PostgreSQL and recovery tests.

Run from the repository root with Bun and Node 24.

```sh
bun install --frozen-lockfile
bun run test
bun run lint
bun x tsc --noEmit
```

Tests, lint and TypeScript checks do not need hosted credentials. A production build requires an explicit browser target through `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; it validates the target and does not contact Supabase during the build. CI uses a deliberately non-routable `.invalid` URL and checks the compiled bundle.

Run the [isolated database suite](tests/database/README.md) with Linux, PostgreSQL and Node. Run the offline restore checks with `python3 -B -m unittest discover -s scripts/recovery` using Python 3.11 or newer. Neither suite needs hosted credentials.

### Connected development

The generated browser client at `src/integrations/supabase/client.ts` is transformed by Vite; do not edit its generated constants. All builds require `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The authenticated server middleware separately reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` at runtime. These four values must target the same approved Supabase project. A build without the browser variables intentionally fails instead of silently using the generated synthetic fallback.

Only a Supabase publishable key or a legacy JWT key with role `anon` is accepted in the browser. Never expose `SUPABASE_SERVICE_ROLE_KEY`, provider secrets or scanner credentials through `VITE_*` variables.

For local Supabase development, set `LEGALOS_LOCAL_DEV=1`, `SUPABASE_URL=http://127.0.0.1:54321` and the local `SUPABASE_PUBLISHABLE_KEY`. This explicit loopback override directs both browser and server development to local Supabase. An unconfigured dev server retains the generated synthetic target; do not use real client data in that mode. See [`.env.example`](.env.example).

For end-to-end checks use isolated staging with the matching migration ledger, private bucket, Auth redirects and synthetic users. Create two firms, grant a solicitor access to one restricted matter and verify the following workflows.

1. Create a firm and confirm one active owner and seven default firm document folders.
2. Convert an enquiry to a client and matter. Save a task, edit it in a second session and check that an older draft cannot overwrite the deadline.
3. File a small synthetic PDF and a second version. Verify both downloads, preview, activity, access revocation and failure recovery. Check that the other firm cannot retrieve the document.
4. Create and issue a draft invoice, record a partial payment, retry with the same request ID and confirm the balance before paying the remainder.

Record the target, commit and results in the handover. The isolated SQL harness covers database behaviour only. Hosted browser checks remain open.

GitHub `main` is the source of truth. Schema changes must be forward-only migrations under `supabase/migrations/`. Never modify a migration already applied to a shared database. Verify live Supabase state after deployment and update the development handover. Follow `AGENTS.md` for coding, security, migration and testing rules.

Never commit service-role keys, provider secrets or other credentials. Use the appropriate local/deployment secret configuration.
