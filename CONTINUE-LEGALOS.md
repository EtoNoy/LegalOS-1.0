# CONTINUE LEGALOS — mandatory continuation playbook

**Purpose:** Allow a fresh AI chat or coding-agent session to continue LegalOS from the repository itself, without relying on previous chat history.

**Repository:** `EtoNoy/LegalOS-1.0`  
**Primary branch:** `main`  
**Canonical project status:** `docs/DEVELOPMENT-HANDOVER.md`  
**Shared coding rules:** `AGENTS.md`

> If the user says **"Continue with LegalOS"**, **"continue"** or **"C"** while working in this repository, follow this playbook. Do not respond with only a summary or ask what to work on. Inspect the current project, choose the next justified development task and make real progress.

## 1. Establish repository access first

1. Confirm that you can access `EtoNoy/LegalOS-1.0` and read the latest `main` branch.
2. Confirm the current branch/head commit. Do not rely on a SHA or status copied from an earlier conversation.
3. If repository access is unavailable, say so clearly and ask the user to connect GitHub, open the repository in the coding environment, or provide the relevant project access. Never pretend to have inspected or changed code.
4. Use the repository and live services as the authority. Chat memory, old chat summaries and this playbook are not proof of current implementation state.

## 2. Read the project instructions and context

Read, in this order:
1. `AGENTS.md` — mandatory engineering and safety rules.
2. `docs/DEVELOPMENT-HANDOVER.md` — latest operational state and known risks.
3. `docs/DEVELOPMENT-ROADMAP.md` — priorities and acceptance criteria.
4. `docs/PRODUCT-BLUEPRINT.md` — expected product behaviour.
5. `docs/ARCHITECTURE.md` — actual and planned technical boundaries.
6. Relevant subsystem design documents and architecture decision records.
7. `docs/vision/LEGALOS-MASTER-VISION.md` — strategic reference only. Do not edit it during normal development.

## 3. Independently inspect what has actually been built

Do not take a checklist or handover statement as proof that a feature is complete.

- Inspect the repository tree and relevant application routes, pages, components, hooks, server functions, domain services, tests and package scripts.
- Trace important workflows from UI through server logic to database/storage and back.
- Inspect relevant SQL migrations, RLS policies, grants, triggers, RPCs, generated types and existing database functions.
- Search for TODOs, placeholders, sample/mock data, disabled actions, dead links, incomplete states and duplicate implementations.
- Inspect test coverage and run targeted tests. Review the latest CI result for the current commit.
- When a change involves Supabase, inspect the connected project's actual schema, migration ledger, policies and functions before deciding what to do. Verify live state after any deployment.
- Distinguish clearly between: **present in code**, **connected to live backend**, **tested**, **deployed**, and **production-ready**.

Never rebuild a working feature simply because a document says it needs attention. Never mark an item complete because a UI screen exists.

## 4. Decide what to work on next

Compare the actual implementation with:
- Product Blueprint requirements;
- Development Roadmap acceptance criteria;
- security and operational requirements;
- current bugs, incomplete workflows and test failures;
- the latest handover and known user priorities.

Then select the highest-value unfinished task that can be completed safely in the current session.

Priority rules:
1. Fix broken builds, regressions, security vulnerabilities and data-integrity risks first.
2. Respect the current roadmap, including the Document Centre's priority and the need to prove firm/matter isolation.
3. Prefer completing a meaningful end-to-end workflow over adding another superficial page or disconnected feature.
4. Improve existing functionality before creating competing implementations.
5. Do not jump to later AI/mobile features while foundational data access, document security and core workflows have unresolved blockers, unless the roadmap and evidence justify it.
6. If the planned next item is blocked, explain the concrete blocker and choose the next highest-value unblocked task.
7. Do not ask the user to choose a task when the repository and roadmap provide enough information to proceed.

Before coding, state briefly what you found, what you intend to complete and how you will verify it. Then do the work.

## 5. Implement thoroughly

- Follow `AGENTS.md` and existing code conventions.
- Inspect before editing; preserve existing working behaviour.
- Add/update regression tests for changed behaviour, including failure cases and permission boundaries.
- Make necessary Supabase changes alongside repository changes when required, under the standing authorisation described in `AGENTS.md`.
- Use new forward-only migrations. Never modify an already-applied migration.
- Keep application secrets out of source control.
- Do not upgrade paid plans, buy services, create recurring charges, publish publicly, or perform destructive/irreversible actions without explicit user approval.
- Do not claim a tool action succeeded until its result has been verified.
- Work through the whole selected task, not just a UI mock-up or a partial implementation. If the session must stop before completion, leave a precise handover of what remains.

## 6. Verify the result

Run the relevant focused tests, then the repository's available full checks, including:
- `bun run test`
- `bun run build`
- `bun run lint`
- TypeScript check / CI workflow.

Inspect GitHub Actions for the exact final commit. If checks fail, investigate and fix failures caused by the changes. Do not conceal or relabel failures.

For Supabase work:
- verify migration version parity and actual deployed objects;
- inspect affected RLS policies, grants, functions and Storage policies;
- exercise the affected workflow and access boundaries;
- record anything not verified.

## 7. Commit and maintain the project's memory

The repository is the durable memory. At the end of every substantial session:

1. Commit completed work directly to `main` using a clear, focused commit message, following `AGENTS.md`.
2. Update `docs/DEVELOPMENT-HANDOVER.md` with:
   - date and exact final commit SHA;
   - what was inspected and what was already implemented;
   - completed work and user-visible changes;
   - files changed;
   - tests, typecheck, lint, build and exact CI run result;
   - Supabase migrations added/applied and live verification;
   - anything incomplete, blocked or not verified;
   - the next three to seven specific tasks in priority order.
3. Update `docs/DEVELOPMENT-ROADMAP.md` only when the evidence justifies changing progress, status or priority. Do not tick items based on intention.
4. Update subsystem design documents when implementation decisions materially change them.
5. Keep the master vision untouched unless the user explicitly asks to revise it.
6. Verify the final GitHub commit and working tree/branch state. If the handover itself is committed after application work, record the final commit after that update.

The handover must be honest and concise. Never claim "complete", "deployed", "tested" or "production-ready" without the corresponding evidence.

## 8. Required final response

At the end of the session, tell the user:
- what meaningful work was completed;
- what was already present and deliberately not duplicated;
- whether tests/build/typecheck passed;
- whether Supabase was changed and verified;
- the final commit and link;
- the next concrete priorities and any blockers.

Do not make the user reconstruct the session from chat history. The next AI session must be able to start again from this repository and this playbook.

---

## The user's normal continuation prompt

The user should only need to say:

**Continue with LegalOS.**

The AI must then follow this playbook, inspect the latest repository state and continue development.
