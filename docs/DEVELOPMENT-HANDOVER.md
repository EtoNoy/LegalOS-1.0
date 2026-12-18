# LegalOS Development Handover

**Last updated:** 18 December 2026 (documentation baseline established)  
**Purpose:** The first document a new ChatGPT, Codex, Claude Code or developer should read before continuing LegalOS.

> Treat this as the current operational snapshot, not a permanent product vision. Verify GitHub, CI and Supabase before relying on any status below. Update this file at the end of every substantial development session.

## 1. Start here

Read in this order:
1. `AGENTS.md` — mandatory shared coding, security, migration and testing instructions.
2. `CLAUDE.md` — Claude Code imports the shared `AGENTS.md` instructions.
3. `docs/vision/LEGALOS-MASTER-VISION.md` — stable long-term product vision; do not edit during ordinary development.
4. `docs/PRODUCT-BLUEPRINT.md` — practical product structure and intended behaviour.
5. `docs/DEVELOPMENT-ROADMAP.md` — delivery order and acceptance criteria.
6. `docs/ARCHITECTURE.md` — current technical architecture and planned boundaries.
7. This file — current state, verified backend status, open risks and next actions.

Then inspect the actual code, relevant migrations and latest CI run. Documentation is a map, not a substitute for source inspection.

## 2. Documentation established in this session

The following canonical documents have been created or aligned:
- `docs/PRODUCT-BLUEPRINT.md` — practical product blueprint.
- `docs/DEVELOPMENT-ROADMAP.md` — sequenced roadmap and acceptance gates.
- `docs/ARCHITECTURE.md` — current and planned architecture.
- `docs/DEVELOPMENT-HANDOVER.md` — this operational handover.
- `docs/README.md` — documentation index.
- `CLAUDE.md` — Claude Code entry point importing `AGENTS.md`.
- `CONTINUE-LEGALOS.md` — mandatory fresh-session continuation playbook.
- `AGENTS.md` — expanded shared instructions for both coding agents, including standing Supabase authorisation and spending boundaries.
- `README.md`, `DEVELOPMENT-STATUS.md` and ADR-001 — corrected to distinguish current facts from historical notes.

The continuation playbook is linked from the root README, documentation index, `AGENTS.md` and `CLAUDE.md`. Saying Continue with LegalOS directs a fresh agent to inspect the latest repository and live backend, select and implement the next justified task, run verification, commit to `main` and update this handover. If repository access is unavailable, the agent must disclose that rather than pretend to inspect it.

These changes are documentation and agent guidance only. No application source, database schema, live Supabase data, Auth configuration or Storage configuration was changed in this documentation session.

## 3. Repository and development rules

- Repository: `EtoNoy/LegalOS-1.0`.
- Branch: `main`.
- The product owner prefers direct commits to `main`; keep commits focused and leave the branch buildable.
- GitHub is the source of truth for application code, tests, migrations and documentation.
- The connected Lovable project syncs commits from the connected branch; do not rely on Lovable AI to author code or schema.
- The product owner has authorised necessary Supabase backend changes alongside repository work. Apply and verify migrations when required; never assume a committed migration is deployed.
- Do not upgrade Supabase, Lovable or other paid services, buy products, publish the application or incur new recurring charges without explicit approval.
- Do not store secrets in the repository, logs, fixtures or documentation.
- Do not rewrite published Git history, force-push, rebase, amend or squash pushed commits.

## 4. Current product state

LegalOS is an operating system for legal practice, initially validated against the needs of Frontline Lawyers and an Australian small-firm workflow.

Implemented foundations visible in the repository include:
- React/TypeScript/TanStack Start application with shared workspace navigation and settings.
- Supabase Auth and protected application routes.
- Firms, profiles, memberships and roles.
- Firm-scoped clients, enquiries, matters, parties and related records.
- CRM enquiry pipeline, follow-ups and conversion workflows.
- Matter workspace with overview, tasks, documents, activity and billing areas.
- Matter events/court dates and defence-related fields.
- Firm task queue, assignments and dashboard/Today workflows.
- Document Centre with private Storage, immutable versions, resumable upload foundations, signed previews/downloads, activity, filing folders, metadata search, pagination and saved views.
- Time entries and audited correction workflow.
- Draft invoice creation, invoice items and idempotent payment recording.
- Firm settings and personal preferences.
- Audit events and matter ethical-wall foundations.
- Quick Add workflows, including existing time recording and draft invoice creation.

This list is a summary, not a guarantee that every workflow is production-ready. Inspect the current route, server function, SQL function, RLS policy and test for the feature being changed.

Known future or incomplete areas include OCR/full-text document content search, malware scanning, server-verified file integrity, document retention/legal holds, independent object backup/restore, deeper email/calendar/payment/accounting integrations, client portal production workflows, LegalOS Intelligence, Legal Drafting Studio and the mobile application.

## 5. Live Supabase snapshot — verified 18 December 2026

- Project ref: `lxrairlqtdyfdoasuytw`.
- Status: `ACTIVE_HEALTHY`.
- PostgreSQL: 17.12.
- Reported region: `ap-northeast-1`.
- Organisation plan: Free (latest known).
- Live migration versions: 84.
- Repository migration files: 84.
- Version lists: identical, verified by comparing all version prefixes against the live migration ledger.

The latest 16 migrations from 17 December are deployed, including legacy payment RPC revocation, structured invoice creation, matter-folder seeding, public intake rate limiting, SECURITY DEFINER search-path hardening, billing ethical-wall enforcement, currency-aware billing, document matter integrity metadata, document-version validation, live firm analytics, failed Storage cleanup verification, upload extension parsing and trigger/cleanup hardening.

The exact migration history is in `supabase/migrations/`; do not rename or modify deployed migrations. Add forward-only migrations.

### Important live limitations
- `ap-northeast-1` is not an Australian region. Do not claim Australian data residency. Resolve the region and contractual data-processing requirements before using real client data.
- Leaked-password protection is disabled and unavailable on the current Free plan. Do not state that it is enabled.
- A previous live security scan reported three intentionally public SECURITY DEFINER endpoints and 33 authenticated-callable SECURITY DEFINER functions. The endpoints require continued function-by-function review; do not blanket-revoke grants.
- A separate staging project/branch was not available during the 17 December migration deployment. Establish a test/staging target before the next major migration batch.
- Live SQL verification after deployment confirmed the legacy five-argument non-idempotent payment RPC is no longer executable by anon/authenticated; the six-argument idempotent RPC remains available to authenticated callers. Billing aggregate/payment-write matter checks and failed-document cleanup object verification are present in live definitions.
- These catalogue checks do not replace adversarial tests or a full independent security audit.

## 6. Production and real-client-data caution

The app should not yet be represented as ready for unrestricted real client/matter data. The connected project is in a non-Australian region, and important security, operational and document lifecycle checks remain outstanding.

Before real-client use:
1. Decide the required data residency and migrate/establish an appropriately located production environment.
2. Establish a separate staging/test project.
3. Run adversarial multi-firm and matter-ethical-wall tests against deployed RLS and RPCs.
4. Review all SECURITY DEFINER functions and Storage policies.
5. Complete malware scanning, file integrity verification and document backup/restore.
6. Verify database backup restoration and object-storage restoration together.
7. Verify MFA, session controls, account recovery, monitoring and incident response.
8. Complete an independent security assessment and applicable legal/privacy/vendor review.

## 7. Latest verified CI

- Workflow: `LegalOS checks`.
- Last fully verified successful run before the documentation restructuring: [run 50064084284](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50064084284), commit `f58b0c977a2ea4679d4ecf4f388cb6b270122ff3`; tests, TypeScript check and production build passed.
- The documentation-only commits through `7db4e3302f3fe00494ee187218f7494529d22b74` triggered newer CI runs. The latest observed run is [run 50197749184](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50197749184), which was pending at the time of this update.

Inspect the latest run for the exact final commit before relying on its result. Never infer CI success from an earlier commit.

## 8. Immediate recommended work

1. **Environment and security gate:** resolve Australian region/data-residency requirements, create a staging project and formalise a repeatable deployment workflow.
2. **Document Centre:** finish malware scanning/quarantine, server-verified checksums, OCR/content indexing, bounded server-side filtering, independent object backup and tested recovery.
3. **End-to-end practice workflows:** verify enquiry → client → matter → task/event → document → time → draft invoice → payment with realistic role and ethical-wall combinations.
4. **Security tests:** automate cross-firm isolation, role permissions, suspended memberships, ethical walls, Storage lifecycle and RPC grants.
5. **AI foundation design:** after data and document access boundaries are demonstrably sound, design the central provider-independent LegalOS Intelligence service.
6. **Legal Drafting Studio:** prioritise matter-aware, editable, source-grounded drafting; do not send confidential matter context to a provider until its terms and processing controls are approved.
7. **Mobile:** design it as another client of the shared backend and AI service; do not create a second data store.

See [Development Roadmap](DEVELOPMENT-ROADMAP.md) for the complete sequence.

## 9. Required end-of-session handover update

At the end of every substantial session, update this file with:
- date and exact final `main` commit SHA;
- summary of changed files and user-visible behaviour;
- what was already present and deliberately not duplicated;
- tests, typecheck, build and lint results, including links to CI runs;
- exact Supabase migrations added and applied, with live migration count and version parity;
- live Supabase changes verified (and changes not made);
- outstanding bugs, risks, blockers and known limitations;
- next three to seven concrete priorities.

Do not write "complete" where only a UI stub, local test or migration file exists. Distinguish committed, deployed, tested and production-ready.


## 10. Continuation playbook implementation

- Added root-level `CONTINUE-LEGALOS.md` and made it mandatory through `AGENTS.md` and `CLAUDE.md`.
- Added the one-line continuation workflow to the root README and documentation index.
- Added the playbook milestone to Phase 0 of the roadmap.
- The playbook explicitly requires current repository access, source-code inspection, live Supabase/CI verification, evidence-based task selection, implementation, tests, direct-main commit and handover update.
- Current branch head before this handover refresh: `78e7a1de0cabd803f4a663dad9afc9a1a9ce4614`.
- Latest CI run observed for that commit: [run 50281384305](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50281384305), queued at the time of this update. Earlier repeated documentation pushes caused some superseded runs to be cancelled; do not treat those cancellations as test failures. Verify the final run for the handover commit before declaring CI green.
