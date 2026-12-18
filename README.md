# LegalOS

**LegalOS — The operating system for modern legal practice.**

LegalOS is a legal-practice management platform being developed initially around the workflows of Frontline Lawyers, with the intention of supporting other Australian legal practices over time.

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
- Quick Add workflows, including existing time recording and draft invoice creation.

Some areas remain sample-data previews or incomplete. Consult the handover and roadmap before treating any capability as complete or production-ready.

## Important production warning

**Do not treat the current connected environment as approved for unrestricted real client or matter data.**

The connected Supabase project is healthy and its 84 live migration versions match the 84 repository migration files (verified 18 December 2026). However, its reported region is `ap-northeast-1`, not Australia. Australian data residency and contractual processing requirements have not been resolved. The Document Centre also has important remaining operational work, including malware scanning, OCR/content indexing, server-verified integrity, retention/legal holds and independently tested object backup/restore. Cross-firm and matter ethical-wall controls require continued adversarial testing and independent security review.

See [Development Handover](docs/DEVELOPMENT-HANDOVER.md) and [Security Review](SECURITY-REVIEW.md) before using sensitive data.

## Technology and development

- Runtime/tooling: Bun.
- Application: React + TypeScript + TanStack Start.
- Build: Vite.
- Database/Auth/Storage: Supabase.
- Tests: Vitest.
- CI: GitHub Actions (tests, TypeScript check and production build).

Typical local commands:

```sh
bun install
bun run dev
bun run test
bun run build
bun run lint
```

GitHub `main` is the source of truth. Schema changes must be forward-only migrations under `supabase/migrations/`. Never modify a migration already applied to a shared database. Verify live Supabase state after deployment and update the development handover. Follow `AGENTS.md` for coding, security, migration and testing rules.

Never commit service-role keys, provider secrets or other credentials. Use the appropriate local/deployment secret configuration.
