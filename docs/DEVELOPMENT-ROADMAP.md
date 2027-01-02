# LegalOS Development Roadmap

## 1 January 2027 — Vertical pages and document review

Drafting now supports vertical sheets, grouped body changes with decisions, comment threads, live contents, bookmarks, linked references, editable footnotes and endnotes, document inspection and clean copies. See [Word coverage](DRAFTING-CAPABILITIES.md).

1. Verify hosted two-user save conflicts and revoked access. Validate review payload size limits and establish server-backed reviewer identity before using labels as attribution.
2. Test Word desktop interoperability, then implement native review exchange and updateable Word fields. Current exports include proposed changes and strip internal review data.
3. Extend vertical pagination to browsers without column wrapping and test per-page footnotes, section layouts, captions and page references against print output.

## 1 January 2027 — Word feature implementation

- [Capability register](DRAFTING-CAPABILITIES.md) maps sections 1–23 of the Word specification and records the remaining acceptance gates. This increment covers editing, page geometry, nested list import, legal templates and reference navigation.
- Next prioritise mixed-document fidelity, sections and named styles, then persistent anchors, fields, contents and notes. Plan attributed revisions and comments with matter-specific access checks. Compare document services against a synthetic corpus before any infrastructure decision.
- Scanner and AI engine work remains paused.

## 1 January 2027 — Drafting, firm oversight and billing

- Continuous drafting, focus, page jump, owner-only Settings audit review and invoice follow-up filters implemented. Next verify draft recovery and document layout on physical phones, then extend invoice filtering and totals across the entire authorised ledger.
- Verify session expiry and owner demotion across tabs. Review production framing and script policy against required embedding, authentication and document previews. Keep hosted scanning and AI engine work paused at the owner’s request.

## 1 January 2027 — Interactive sign-in and next release checks

- Centred authentication card and pointer-responsive background implemented. Render is reported working by the owner. Verify the new revision on the actual staging URL, including sign-in and password recovery.
- Prioritise the hosted scanner and uploader canary, evidence provenance and restricted-user checks, then large transfers, independent recovery and AI answer quality. Keep synthetic data until the operational and privacy checks are complete.

## 31 December 2026 — Independent staging and evidence matching

- Render Free Blueprint prepared for successful main checks. See [activation and costs](STAGING.md). Connect Render and GitHub, verify the first deployment and compare the next automatically deployed revision. No independent URL confirmed yet.
- The staging browser check covers the access gate, JavaScript loading and sign-in controls. Next test authenticated owner and restricted-member sessions and confirm Supabase email callbacks.
- Evidence searches now distinguish parent, spouse and partner wording and keep the requested action. Next evaluate mixed accounts, pronouns, legal aliases and false positives on labelled synthetic matters. Persistent model hosting and isolated scanner and uploader hosts are still outstanding.

## 31 December 2026 — Sign-in, settings and large matters

- Sign-in uses a responsive animated arch, pause and reduced-motion controls. Ten firm settings lists now support explicit confirmation, paste preview and individual removal. Next verify with an authenticated owner on mobile, including a concurrent save.
- Matter AI checks explicit girlfriend/boyfriend role reversals and links wording clues to excerpts. Evaluate passive language, ambiguous actors and denials with solicitor-labelled cases before generalising.
- Worker v36 cut local mixed PDF reads from 204 to 103 for 102 scans across 8,000 pages. Measure real hosted memory, timeouts and retry counts after scanner provisioning.
- Local supervised ClamAV and simulated storage passed 15,000 small files. Provision separate persistent scanner and uploader hosts for a hosted canary, then staged batches. Keep quarantine enforced. Dedicated model hosting and evidence quality evaluation are still pending.

## 31 December 2026 — Cited answers and counterevidence

- Verified synthetic owner retrieval and generation with hosted Supabase records and a temporary private Qwen model. A different matter returned no PDF match. Compare the revised short-page instructions against solicitor-reviewed answers before relying on interpretations.
- Matter AI searches for opposing accounts, corrections and exceptions alongside the original question. Four searches and twelve excerpts remain the maximum. Measure recall and irrelevant matches across realistic negatives, ambiguous roles and multiple matters.
- Hosted worker v34 handles compressed runtime assets. Local 8,000-page mixed OCR passed with 102 scans. Next measure hosted CPU, retries, transfer volume and cost after scanner provisioning, then reduce repeated file reads. Keep quarantine mandatory.

## 31 December 2026 — Large PDF related wording

Delivered optional related-wording search with nearby keyword ranking and role reversal and denial cues. Verified the production worker on an 8,000-page synthetic text PDF. The local reader has a fixed vocabulary. Hosted ingestion, mixed scan recall and full authenticated generation remain separate validation milestones.

## 31 December 2026 — Private model and evidence coverage

Verified local Qwen generation with structured quotations and synthetic retrieval, plus authenticated hosted search, daily evidence and a proposed checklist. Case search now prioritises separate documents and pages within the existing twelve-excerpt budget. Daily briefs surface both sides of conflicting accounts and offer reconciliation steps.

Still open are a conflict-free hosted generation test, restricted-user browser checks, durable inference infrastructure, real 8,000-page ingestion and recall measurements, and the hosted quarantine and transfer canary. Keep public release and real client use gated on security, residency and quality review.

## 31 December 2026 — Cited daily briefs and cross-record checks

Ask retains the automatic dashboard brief. Lawyers can now review a single matter and request a generated daily briefing with matched quotes from document and operational sources. Comparison checks include shared dates and references, change wording, scheduling overlaps, task collisions and possible preparation gaps. Review tasks flow into existing approvals. The evidence window is bounded and requires human verification.

Next validate signed-in permissions and provider quality on synthetic matters. Extend source coverage and benchmark contradictory evidence before considering wider context or scheduled delivery. Calendar and correspondence writes remain separate future approval workflows. Keep hosted intake blocked until scanner and uploader provisioning.

## 31 December 2026 — Daily briefing and action approvals

Delivered automatic in-app priorities on opening Ask, dashboard refresh, direct workload queues and saved queue follow-ups. A lawyer can prepare, edit, approve or decline a matter checklist and inspect recent decisions. The first workflow creates 2–5 self-assigned tasks atomically. Briefing and plan suggestions are rule-based. No scheduled delivery, unrestricted model actions or automatic correspondence.

Next test the signed-in browser across roles, define retention and verify source links for additional categories. Expand conversational reasoning with permission-checked references, then add independently reviewed action types. Hosted scanning and transfer still require the separate environments.

## 31 December 2026 — Private Ask history and evidence review

Delivered private opt-in question history, literal search with pagination across saved questions and authorised Matter AI threads, direct thread resume, and per-matter evidence review. The review shows matching and absent clue types, tied leads, chronology, conflicting accounts and original citations. Coverage is limited to returned excerpts. A missing clue does not establish absence from the file.

Next test hosted session changes and restricted roles, define retention and deletion for sensitive prompts, and benchmark recall on ambiguous queries. Extend the daily brief with source links and approval-gated actions with audit records. Keep provider generation scoped to individual matters. Run the hosted intake canary once scanner and uploader environments exist.

## 30 December 2026 — Assistant workspace and transfer planning

Delivered the dedicated /ask page, quick popup, keyboard access, session question navigation, dashboard brief and follow-up lists for tasks, enquiries and matters awaiting clients. Managed transfer now supports a source-byte ceiling before any remote call. The ceiling cannot guarantee a provider bill.

Next verify the hosted assistant with owners and restricted users. Persistent firm-wide chats require explicit retention controls and permission revalidation. Keep model analysis matter-scoped until those protections are tested. Provision scanner and uploader separately for a hosted canary before large transfers.

## 30 December 2026 — Intake and universal assistant

- Implemented supervised polling and a resumable transfer with first-file verification and bounded batches. Completed the local 15,000-file drill with official signatures. Separate hosted worker and uploader provisioning, hosted canary, large mixed-file testing and off-site recovery remain open.
- Ask LegalOS now offers authorised record discovery, optional legal document excerpts, result filters, refinement, selected-matter analysis and a task draft for human review. Four dashboard count questions use dashboard data. Generative analysis remains matter-scoped.
- Next expand retrieval coverage and measure recall on ambiguous cases, then add audited multi-step action approvals with idempotent execution. Keep external sends, financial changes and permission changes outside automatic execution. Verify live role isolation before expanding rollout.

## Settings — 30 December 2026

Delivered role-aware navigation, direct search for configuration fields, responsive membership controls, retry and discard, conflict review on refresh, searchable change logs and preference-aware in-app notifications.

Next test two simultaneous owner sessions, implement version checks on save, and verify preferences and document counts in a restricted staff session. Add enforcement and delivery workflows separately with explicit approvals and audit records.

**Last reviewed:** 30 December 2026

Migration 20261229001500 is live. The synthetic firm requires a clean scan before releasing browser uploads. The worker requires JWT verification. The private Node release includes shared chat and drafting limits. Test authenticated traffic across instances before wider rollout. Remaining priorities include a dedicated scanner, hosted bulk transfer and independent recovery.
**Source of truth:** GitHub `main`, the deployed Supabase project and the current [Development Handover](DEVELOPMENT-HANDOVER.md).  
**Strategic reference:** [Master Vision](vision/LEGALOS-MASTER-VISION.md).

> This roadmap is a prioritised delivery plan, not a promise of dates. Check the code and live environment before marking any item complete. Do not repeat work that is already implemented.

## Production work in progress

1. **Infrastructure and security.** [Encrypted synthetic recovery](operations/BACKUP-AND-RESTORE.md#encrypted-offline-export-and-recovery-rehearsal) now checks database, files, pointers and restricted access. Replica monitoring checks transfer age and remote integrity. Local ClamAV passed the EICAR and benign controls with official definitions. Managed claims require fresh signatures and both control verdicts. Provision a separate scanner host for hosted imports. Next agree residency and independent key custody, schedule protected off-site copies, test actual provider recovery and verify hosted release after a clean canary scan.
2. **Bulk processing.** The filing queue supports filename search and local format review, pages 25 rows, retains distinct same-metadata files and waits for active uploads before pausing. Same-tab retries reuse a confirmed Storage upload while resolving uncertain finalisation. Queue state is scoped to the user and firm. CI exercises 15,000 synthetic records and separately tests the queue. A [durable operator ledger](operations/MANAGED-INTAKE.md) and hosted scan gate cover managed imports. The intake audit checks source drift before transfer. Local simulated intake passed 15,000 readbacks. Chromium saved and recovered 15,000 small encrypted files with byte comparison. Optional encrypted reload protection now restores a 256 MiB queue in the same tab for up to 12 hours. Next verify signed-in interruptions, implement idempotent creation for ambiguous requests, and test scanner operation, folder mapping and 15,000-file hosted reconciliation.
3. **[Firm evidence search](MATTER-AI-HOSTED.md#firm-evidence-search).** Explicit global document content search combines semantic and text candidates. Explicit partner role patterns now break ranking ties and flag possible denials. The server rechecks current document versions and privileged roles after retrieval. Users can filter returned excerpts by matter. Next benchmark vague witness descriptions, resolve client relationships against verified parties and exercise revocation in two live sessions. Combined search now covers 20 authorised record types alongside semantic document retrieval. Next benchmark cross-record recall, add structured date and amount filters, evaluate semantic indexing outside documents and review audit requirements.

## Matter AI delivery order

Private threads, record summaries, issue assessments and briefing downloads are available for synthetic testing. The first engine upgrade adds strict provider findings with checked quotations and a filterable review of current indexed files. [Deployment and limits](MATTER-AI-HOSTED.md).

1. **Engine reliability, now.** Strict findings now check numeric tokens and reject quotations clipped through numbers. Benchmark false conflicts, omissions, citation support and abstention with solicitor-labelled Australian matters. Verify an approved external model on synthetic data and enforce shared cost limits before expanding usage.
2. **Matter intelligence, in progress.** The evidence graph stores directed claims by source revision. Solicitors can approve, reject and correct values. Evidence replacement retires prior links and preserves review history. Next add side-by-side version differences, explicit identity resolution and evidence-aware use of approved facts in briefs. Expand snapshot coverage beyond 12 files and 1,024 excerpts. Keep OCR separate until verified.
3. **Intelligence workspace, in progress.** [Interactive evidence timeline and clause comparison](MATTER-AI-HOSTED.md#evidence-timeline-and-clause-comparison) now connect disputed values and order checks to original versions and page labels. Compare accounts across filters, inspect missing context and prepare follow-up questions. Next verify signed-in restricted matters, deep-link into original pages, test assigned tasks through the signed-in UI and benchmark source coverage.
   - **Contract review, first pass.** Nine topic rules, side-by-side source selection, text and figure differences, verification prompts and briefing leads. [Amendment chains, defined terms and linked solicitor tasks](MATTER-AI-HOSTED.md#contract-review-and-evidence-tasks) now support explicit references. Next recover full clause boundaries, verify precedence and compare firm-approved precedents. Validate on solicitor-labelled contracts before any risk scoring.
   - **Large case files, in progress.** Hosted PDF jobs cache digital segments and chain up to eight leases. The local 8,000-page fixture used 70 reads. Next benchmark a full hosted run including dense pages, monitor CPU and cost and reduce repeated scan downloads.
   - **[Conversational case search](MATTER-AI-HOSTED.md#conversational-case-search).** Up to four searches, 12 reviewed excerpts, exact page comparisons, relative page follow-ups and required page citations. Next verify signed-in model answers on labelled cases, add document-specific focus, then produce coverage-tracked section summaries and reconcile evidence across the full file before offering exhaustive reports.
4. **Australian legal research.** Secure source rights and verify jurisdiction, currency, treatment and paragraph references before offering authorities.
5. **Drafting workspace, in progress.** [Word capability review and integration choices](DRAFTING-EDITOR.md#word-integration-and-capability-review--26-december-2026). Template previews, matter-specific title search and sorting, six ribbon tabs, editable DOCX body import, Word export, live A4 pagination, table editing, local pictures, repeating headers and footers, page numbers, manual breaks, margin presets, A4 printing and opt-in reviewed facts for generation and rewriting are implemented. Draft checks now link reviewed evidence to revisions, compare version text and figures and support a read-only AI review. Next benchmark the quality of concerns and missed contradictions on solicitor-labelled samples, verify signed-in review with changing access, add stable claim lookup and paragraph-specific citations, verify native Word round trips, then test long tables and alternate print engines, add section layout, first-page variants, footnotes, tracked revisions and a Word task pane prototype. Confirm Microsoft partner eligibility before planning embedded Word.


## How to use the roadmap

- **Now** means the next highest-value work, not a claim that it has already started.
- **In progress** means code exists but the end-to-end capability still needs completion or verification.
- **Later** means intentionally deferred.
- Mark an item complete only when its acceptance criteria are met and evidence is recorded in the handover.
- Reprioritise when testing with the initial firm reveals a more important blocker.
- Keep the master vision unchanged during ordinary roadmap maintenance.

## Current product strategy

Build LegalOS specifically for Australian law firms with 1–3 practising lawyers. The product must cover the essential work of a small practice—clients and enquiries/CRM, matters, documents, tasks, calendar, correspondence, time and billing—inside one connected system.

**Clarity, organisation and ease of use are the leading product priorities.** LegalOS should feel straightforward even when the underlying workflows are sophisticated. Prioritise predictable navigation, plain-language labels, useful defaults, clear matter context, findable information, consistent interactions and efficient completion of common tasks.

Do not add more modules simply to increase the feature count. First verify that the existing capabilities work together end to end and that a lawyer can understand and use them without training. Use Frontline Lawyers as the initial workflow-validation environment, while keeping the initial product scope focused on the needs of a 1–3 lawyer firm.

Security, document integrity, reliable billing and operational readiness remain release gates. Advanced AI, mobile and broader enterprise capabilities remain future scope and must not displace usability or the dependable small-firm core.

## Phase 0 — Establish a reliable development system

**Objective:** Make it easy for any coding agent or developer to understand the project and continue safely.

- [x] Preserve the stable master product vision separately from implementation.
- [x] Establish this product blueprint, roadmap, architecture and handover structure.
- [x] Keep shared coding instructions in `AGENTS.md`.
- [x] Add a Claude Code entry point that imports the same instructions.
- [x] Add a repository-driven fresh-session continuation playbook that requires code inspection, implementation, verification and handover updates.
- [ ] Reconcile the five latest repository-only migrations (`20261228170000`–`20261228210000`) with the hosted synthetic project's ledger before the next hosted deployment. The last verified hosted ledger remains at `20261228013551` (127 applied); the repository is now at 132.
- [x] Maintain a [disposable PostgreSQL migration and RLS environment](../tests/database/README.md). Hosted staging remains open.
- [x] Check published migration history and require new versions in the handover in CI. Live ledger comparison remains manual.
- [x] Document [local development and end-to-end setup](../README.md#technology-and-development), including environment variable names. Hosted checks are pending.
- [x] Add a build-time Supabase target guard: explicit VITE URL/publishable key for builds, secret/service-role rejection, generated-client drift failure and CI bundle-target assertion. This does not create separate staging/production projects or settle data residency.

**Exit criteria:** A new coding session can inspect the handover, read the architecture and agent rules, run tests, understand live-vs-repository database state and continue without guessing.

## Phase 1 — Complete and validate the core practice-management product

- [x] Require clear conflict status for new enquiry conversions. Preserve existing records and atomic retries.
- [x] Include overdue partial invoices in both queues and require complete payment totals before invoice export.
- [x] Open search results directly by ID, page client choices and check existing matters for the chosen client.
- [x] Verify responsive Quick Add, signed-in matter and billing checks, and a hosted 200-page mixed PDF through cited download.
- [ ] Repeat at large firm scale, benchmark the normal dispatch cadence and check real phone keyboards.

**Objective:** Make existing core workflows dependable for the initial Australian law-firm use case.

### 1A. Matter and client workflows
- [x] Live client and matter records with firm-scoped access.
- [x] Matter workspaces with overview, tasks, documents, activity and billing sections.
- [x] Matter dates/events, defence details and related people/parties foundations.
- [x] CRM enquiry pipeline, follow-up and conversion foundations.
- [x] CRM board and list views, firm-wide register filters and stable pagination, exact pipeline/record counts, actual due follow-up tasks, and searchable create-or-link conversion.
- [x] Client profile direct client/matter document register, original enquiry history, complete activity search, historical activity date, and staff-assigned matter follow-ups.
- [x] Reject stale enquiry form, owner and stage changes; preserve converted client outcomes.
- [ ] Validate the new CRM register, conversion, client documents and activity flows in a signed-in hosted browser for a synthetic owner and solicitor, including larger and restricted-matter datasets.
- [x] CRM: transactional owner-only pipeline configuration, required entry fields, prospective stage duration and event history, stage targets, unsuccessful/hold reason and review controls, structured intake and qualification, communication outcomes, and internal opt-in stage follow-up automation.
- [x] CRM: private saved filters, receipt-cohort source/conversion insights, all-date stage workload, client contacts and contact conflict-search coverage, plus non-destructive grouped duplicate review. Archived pipeline records remain available for review; only active pipelines accept new intake.
- [x] CRM: generic client follow-ups without a matter and full paginated client task register with exact open/overdue counts and restricted-matter access checks.
- [ ] CRM next: a reviewed, transactional, reversible-or-auditable merge with a complete cross-module reference inventory; engagement acceptance, verification of legal key dates, richer parties/consent and combined timeline, source/referrer details and practitioner usability validation. Do not automatically contact clients.
- [x] Verify the complete enquiry-to-client-to-matter journey in a connected test environment. Mobile Chrome layout and hosted synthetic records verified on 24 December 2026 (Sydney).
- [ ] Improve matter correspondence and activity context without duplicating the communications register.
- [ ] Complete firm onboarding, firm switching and membership lifecycle.
- [ ] Complete professional profiles, signatures, invitation lifecycle and granular permission presets.
- [ ] Verify account time zones in hosted browsers and audit remaining device-local reporting, billing and document displays.

### 1B. Document Centre — highest-priority product subsystem

- [x] Give the register the full workspace by default, group filing context, and expose current version preview, download and refiling in the details header on the development branch.
- [x] Verify hosted OCR and authenticated retrieval above the former 1 MiB and three-scan limits using synthetic data. This validates the opted-in Matter AI indexing path only; it does not make the ordinary Document Centre upload path a mandatory scanned/quarantined ingestion pipeline.
- [x] Verify responsive layouts at 320, 390 and 410 CSS pixels and run separate 200-page extraction and database tests.
- [ ] Exercise large multi-client libraries, physical phones, keyboard-only filing and a full 200-page hosted synthetic upload with practitioners before wider release.
- [x] Private Supabase Storage bucket and firm/document/version-scoped object paths.
- [x] Immutable document versions and upload finalisation workflow.
- [x] Resumable upload support and upload recovery foundations.
- [x] Short-lived authorised previews/downloads and document activity records.
- [x] Firm/matter access checks and ethical-wall-aware document access.
- [x] Document metadata search, keyset pagination, saved views and folder hierarchy foundations.
- [x] Failed-upload cleanup verification against the actual Storage object row.
- [ ] Complete end-to-end adversarial testing for cross-firm, restricted-matter, pending, failed, deleted and historical versions.
- [ ] Move the on-demand server byte comparison into a trusted ingestion worker with immutable evidence and release controls. The proposed fail-closed design and acceptance criteria are recorded in [ADR-002](architecture/ADR-002-document-quarantine-and-server-verification.md).
- [x] Gate new browser uploads and revisions for the enrolled synthetic firm.
- [ ] Connect a dedicated scanner and verify live quarantine, release and failure handling under ADR-002. Confirm region, processing terms and worker capacity.
- [x] Implement a separate synthetic-firm Matter AI OCR/text extraction, page-aware indexing, hybrid full-text/vector search and permission-aware retrieval pipeline. See [hosted Matter AI operations](MATTER-AI-HOSTED.md). This is not complete firm-wide production ingestion: ordinary browser uploads still lack a verified mandatory hosted scan/quarantine gate, persistent cross-reload queue and approved production deployment.
- [ ] Verify filtered views and bounded complete exports on staging, then extend interactive sorting beyond loaded pages.
- [ ] Implement retention schedules, legal holds, defensible deletion and restoration workflows.
- [ ] Implement independent object backup/replication and prove restoration of both object bytes and Postgres metadata.
- [ ] Implement firm storage quotas, usage reporting, lifecycle monitoring and operational alerts.
- [ ] Evaluate a provider-neutral storage adapter and enterprise object storage only against verified requirements.

### 1C. Tasks, calendar and Quick Add
- [x] Live firm task queue, assignments, status changes and dashboard refresh.
- [x] Court-date and task reminders foundations.
- [x] Quick Add for existing supported workflows, including time capture and draft invoice creation.
- [ ] Audit the entire Quick Add menu against existing full-page workflows; add only missing, genuinely faster workflows.
- [ ] Add safe natural-language Quick Add only after a validated intent schema, preview and confirmation flow exist.
- [ ] Complete calendar provider integrations and robust timezone handling.
- [ ] Verify notifications, delivery, preferences and access scoping.

### 1D. Billing and finance
- [x] Time entries and audited correction workflow.
- [x] Draft invoice creation with saved firm billing defaults.
- [x] Transactional/idempotent payment recording foundations.
- [x] Ethical-wall-aware billing aggregate and payment-write protections deployed.
- [x] Currency-aware billing summary and firm analytics foundations.
- [ ] Test complete billing workflows with realistic multi-matter and restricted-matter scenarios.
- [x] Generate individual payment receipt PDFs after a fresh role and record check. Page selected invoice history beyond 500 payments.
- [x] Apply shared firm numbering, tax and currency defaults to new matter drafts. Match decimal invoice previews to PostgreSQL and separate matter balances by currency.
- [x] Compare accessible gross payments by received date, currency and method with manually entered statement totals and export the underlying references.
- [ ] Design durable reconciliation with reviewed exceptions, reversals, settlement dates, fees and audit history.
- [ ] Test receipt access changes and multilingual device rendering on hosted staging. Verify invoice review, issue, delivery, reminders and payment reconciliation.
- [x] Page matters and invoices in Matters & work. Query focused matters independently and page focused tasks and documents. Keep partial-data notices for summaries.
- [x] Find accessible matters across all pages of a client from the directory, activity, follow-up and draft invoice forms.
- [x] Fetch the next scheduled court event independently of the newest 200 events and flag incomplete preparation registers in the printable snapshot.
- [x] Show client and focused matter fee balances across all accessible invoices, grouped by currency.
- [x] Page related people and filter the entire matter by name and role.
- [x] Page evidence and per-exhibit handling histories. Add matter-wide Disclosure filters and counts.
- [x] Refresh billing dates at schedule-zone midnight and on browser resume.
- [ ] Verify hosted paging and role changes, extend evidence search across pages and profile large ledgers on staging.
- [ ] Design trust-accounting requirements separately before claiming support.
- [ ] Add accounting/payment-provider integrations only after provider selection and reconciliation design.

### 1E. Security and production readiness
- [x] The 20 December 2026 baseline had 97 repository migrations matching 97 applied versions. The 28 December hosted snapshot recorded 127 applied migrations through `20261228013551`; the repository now has 131 migrations through `20261228200000`, with the latest four not applied to the hosted project. Do not treat the repository and hosted ledgers as currently aligned.
- [x] Key RLS, billing, document and SECURITY DEFINER hardening migrations deployed.
- [x] Remove permissive-policy OR bypasses from matter-scoped documents, versions, activity, folders, matters, communications, evidence, events, parties, tasks and billing; verify live policy definitions and preserve direct-write restrictions on document versions.
- [ ] Establish a separate staging/test project in an appropriate region and make it the first destination for future major migration batches.
- [ ] Run automated adversarial cross-firm and ethical-wall tests against a real test database.
- [x] Serialize matter-bound SECURITY DEFINER writes with concurrent ethical-wall changes for invoice creation/issue/payment, time entry, court-event adjournment and document checksum updates (migration `20261218121227`; CI and live catalogue verification passed).
- [x] Serialize direct RLS-protected matter-bound INSERT/UPDATE/DELETE operations with ethical-wall changes using a SECURITY DEFINER BEFORE-write trigger on 11 matter-linked tables (migration `20261218121714`; CI and live trigger/catalogue verification passed).
- [ ] Review all SECURITY DEFINER functions individually, including intended grants, auth identity, firm membership and matter access.
- [ ] Enable leaked-password protection by upgrading the Supabase plan if justified and explicitly approved; it is unavailable on the current Free plan.
- [ ] Confirm the appropriate Australian data-residency arrangement. The connected project currently reports `ap-northeast-1`; do not treat this as Australian residency.
- [ ] Complete MFA/session configuration review, secret rotation policy, monitoring and incident response.
- [ ] Perform an independent application security assessment before real client-data use or commercial launch.
- [x] Exercise a local paired cold restore with synthetic document versions and strict current revision verification.
- [ ] Verify database backup restore and independent document-object restore.

### 1F. Everyday usability and connected workflows — immediate product focus
### Implemented source-level improvements (user validation still open)

- [x] Establish the initial LegalOS visual design system: warm neutral surfaces, Forest default accent, editorial typography, semantic states and shared shell refinements; preserve explicit existing Terracotta preferences.
- [x] Refine Today dashboard hierarchy, surfaces, readability, dark-mode tokens and reduced-motion behaviour. The authenticated visual walkthrough and contrast audit remain open.
- [x] Extend the visual system across all primary workspace headings, semantic status labels, tables, filters, empty states, dialogs, buttons and cards; add regression tests for shared heading and status primitives.
- [x] Apply legal-practice dashboard research to Today: surface overdue and due-today tasks beside urgent enquiries and unresolved dates as first-screen priority actions; calculate due-today counts using the selected schedule timezone and isolate the corresponding query cache.
- [x] Refine semantic status treatment so an unstarted or uncleared conflict check is a warning, while a flagged/identified potential conflict is critical; cover both with tests.

- [x] Separate exact total counts from short previews for urgent enquiries and upcoming scheduled dates on Today.
- [x] Show an unknown/loading state rather than a false zero when dashboard attention queries fail.
- [x] Use the selected workspace timezone for the daily greeting.
- [x] Add tablet/mobile reflow for Today, clearer attention labels, and per-currency overdue invoice/fee balances for users with billing access.
- [x] Add a Quick Add enquiry workflow with email/phone duplicate hints, automatic practice-area/default pipeline routing, current-user assignment and conflict status left at **Not started**.
- [x] Make Quick Add mode controls accessible pressed buttons and wrap them rather than requiring horizontal scrolling.

These changes are source-level improvements, not evidence of a completed visual audit or lawyer usability study. The live authenticated browser walkthrough and representative-user testing below remain open.


**Objective:** Make the existing product feel clear, calm and efficient for a 1–3 lawyer firm before expanding its feature set.

- [ ] Complete a route-by-route usability audit of the live application using the actual authenticated UI, not code inspection alone.
- [ ] Validate the primary navigation and page names with small-firm lawyers; use plain-language labels and avoid duplicate or overlapping destinations.
- [ ] Review the Today dashboard for priority clarity, information density, duplicated alerts and clear next actions.
- [ ] Establish shared page-layout and interaction patterns for headings, descriptions, primary actions, search, filters, tables, empty states, loading states and errors.
- [ ] Review the client/enquiry-to-matter journey and remove repeated data entry or unnecessary transitions.
- [ ] Review the matter workspace as the central place to understand a file: client, status, next action, dates, tasks, documents, correspondence and billing should be easy to find.
- [ ] Review document filing and retrieval with realistic lawyer tasks; optimise naming, matter context, search and preview without weakening access controls.
- [ ] Review calendar and task workflows so deadlines, court dates, reminders, assignments and outstanding work are easy to understand.
- [ ] Review time capture, draft invoices, invoice issue and payment recording as one connected billing workflow. Keep trust accounting separately scoped.
- [ ] Add focused usability regression tests for labels, navigation, empty/error states and high-value workflow behaviour where practical.
- [ ] Test common tasks with representative users from the initial firm. Record observed confusion and task friction before declaring the experience improved.

**Usability acceptance criteria:** A lawyer can identify the correct workspace, understand the current record context, locate the primary action and recover from ordinary validation errors without needing technical knowledge. Common tasks should avoid duplicate entry and unnecessary navigation. Do not claim usability has been validated solely from automated tests.

**Phase 1 exit criteria:** The initial firm can complete real-world workflows in a controlled test environment; tenant and ethical-wall controls have adversarial evidence; document backup/recovery is tested; data-residency and vendor requirements are resolved; outstanding security limitations are explicitly accepted or fixed.

## Phase 1.5 — Awareness and temporal foundations (deterministic, pre-AI)

**Objective:** Establish a reusable, explainable requirement lifecycle and timing model before adding AI-driven practice awareness. This work must extend existing matter, task, event, disclosure and document workflows rather than create parallel checklists. It does not remove the Phase 1 Document Centre, security, residency or recovery release gates.

### Product and domain foundations
- [x] Define the Awareness Engine's purpose, requirement states, provenance, timing semantics, event triggers and court-preparation application in [Intelligent Awareness Engine](INTELLIGENT-AWARENESS-ENGINE.md).
- [x] Add a deterministic temporal evaluator that distinguishes unassessed, not applicable, not triggered, in progress, waiting, upcoming, follow-up, review due and overdue states.
- [x] Ensure an expected response date passing does not itself become an overdue alert; an explicit follow-up date is required.
- [x] Remove the fixed matter-opening readiness score that treated unrecorded fields as failed checks; show matter context neutrally instead.
- [x] Design and implement the first persistent requirement schema, typed source provenance, lifecycle history and firm/matter access model in migrations `20261221133000_matter_requirement_lifecycle.sql`, `20261221140000_matter_requirement_provenance_and_source_detachment.sql`, `20261221150000_enforce_requirement_origin_provenance.sql`, `20261221160000_allow_lawyer_timing_provenance_updates.sql` and `20261221170000_audit_requirement_resolution_notes.sql`.
- [x] Add database-enforced creation, applicability, activation, progress, waiting-party, resolution timestamp and audit/history persistence; new requirements default to quiet, unassessed states.
- [x] Add validated links to existing matters, clients, court events, tasks, documents, communications, disclosure and evidence records without copying their contents or creating duplicate work records; incorrect links can be soft-detached with history.
- [x] Restrict authenticated requirement creation to lawyer-origin records; reserve non-lawyer origin and template identity for trusted generators while allowing lawyers to record the timing source they relied on.
- [x] Add authenticated server functions and strict input contracts for matter-scoped requirement reads, creation, updates, source linking and source detachment.
- [x] Build the first Matter Preparation UI for requirement creation, applicability/activation, waiting/follow-up, completion, reasoned dismissal/reopening, timing edits, source navigation/detachment and history.
- [x] Add a firm-wide Today awareness queue for explicitly timed active requirements, with matter navigation and no alerts for unassessed/inactive records.
- [x] Build firm-owned, versioned appearance templates with idempotent additive application and non-destructive change/removal comparison.
- [x] Restrict template matching to the selected court-event kind in the UI and database.
- [ ] Add typed per-item applicability, activation, dependency and event-relative timing rules, including rescheduling behaviour and matter-age/inactivity semantics.
- [x] Add explicit lawyer reconciliation decisions for changed/removed items, with durable review history and a reviewed-version marker.
- [ ] Add automated event-driven reassessment for court-date/order changes, document receipt, communications and task completion.
- [ ] Add event-triggered reassessment for court-date changes, orders, communications, document receipt, task completion and matter-stage changes.
- [ ] Introduce explicit follow-up and review scheduling with timezone-aware business-day rules where required.
- [ ] Replace static court-preparation completeness checks with appearance-specific, source-grounded requirements and lawyer confirmation.
- [ ] Surface only appropriately timed, deduplicated issues in Today and matter workspaces; keep monitoring and upcoming items distinct from attention-required items.
- [ ] Add synthetic end-to-end scenarios for newly opened, long-running, waiting, changed-date, completed and no-longer-applicable matters.

**Design constraints:** An empty field is not automatically missing; an expected date is not a legal deadline; AI suggestions are not authoritative procedural requirements; receiving a document is not the same as reviewing it; and a workflow progress indicator is not a legal-readiness score.

**Exit criteria:** Requirements can be represented and evaluated without premature alerts, every surfaced issue has a reason and source, changes trigger reliable reassessment, and lawyers can confirm, correct, dismiss or mark requirements not applicable. The full workflow must pass access-control, audit, time-boundary and realistic synthetic-data tests before being used in a live practice.

## Phase 2 — AI foundation

**Development branch update, 23 December 2026** — Hosted background indexing and automatic re-indexing are verified on the synthetic firm. Search supports GTE-small embeddings and pgvector, with cited comparisons of event times, invoice totals and due dates. The development branch runs in an owner-only Cloud preview. A cited chronology of dated statements is available on the branch. Worker v10 resumes mixed PDF indexing by page with limits of 8 MiB, 200 pages and 512 excerpts. Opening classifications, references, page citations and OCR provenance are live in the synthetic project. The branch displays quoted metadata and flags conflicting claims within a document. The branch checks for evidence changes before generation and clears search state on matter changes. Verified signed-in hosted search and cited download. The chronology links supporting sources and flags reversed dates and times. Next verify a large scan through normal upload, benchmark throughput and expand classification evaluation. See [hosted operations](MATTER-AI-HOSTED.md).

**Objective:** Create one secure, provider-independent LegalOS Intelligence foundation before building multiple AI features.

- [x] Implement server-only AI orchestration foundations, typed task contracts, matter-scoped retrieval and a gated drafting/generation gateway path. Provider behaviour and retrieval tests remain partly mocked; production provider approval, shared quotas and real-firm validation remain open.
- [ ] Complete and verify production provider adapters behind the server-side gateway. Keep provider choice flexible; do not mark this complete based only on a mocked adapter or project-managed test gateway.
- [ ] Define firm-level provider configuration and model/task routing.
- [x] Implement matter-scoped and synthetic-firm permission-aware retrieval/context assembly, with current-version and caller-visible access rechecks. Firm-wide production knowledge scope, broader source types and continuous revocation remain open.
- [x] Enforce firm membership, role permissions and matter ethical-wall checks in the current matter/evidence retrieval paths, including post-retrieval rechecks. Complete adversarial signed-in multi-user and provider-dispatch revocation tests before production.
- [ ] Complete one mandatory production ingestion pipeline joining hosted malware scan/quarantine, type validation, extraction/OCR, indexing and permission-aware retrieval. The AI index and managed-intake scanner exist as separate synthetic/tested paths; browser uploads in the enrolled synthetic firm are held until a scanner connects and returns a clean verdict.
- [ ] Add a vector/semantic search strategy only alongside source-level access checks and exact-record retrieval.
- [ ] Define structured citations/provenance for every retrieved source and distinguish source evidence from model-generated analysis.
- [ ] Add provider retention/training/location policy checks, configurable data minimisation and sensitive-data controls.
- [ ] Add AI audit events, usage metering, cost limits, quotas, latency/error metrics and safe retries.
- [ ] Create evaluation datasets and regression tests using synthetic or approved redacted legal material.
- [ ] Add user controls for provider/model selection where appropriate; do not expose unsafe technical complexity.

**Initial implementation:** `docs/LEGALOS-INTELLIGENCE-ARCHITECTURE.md` records the provider-flexible, firm-wide target and matter-first vertical slice. The initial branch adds provider-neutral contracts and a testable matter orchestration core. It does not yet connect a provider, document index, database, UI or audit store.

**Exit criteria:** A user can make a controlled test request and receive a source-grounded result from authorised context; unauthorised and ethical-wall-restricted material is never included; costs, errors and provenance are observable.

## Phase 3 — LegalOS Intelligence

**Objective:** Deliver the highest-value legal AI workflows using the shared foundation.

Suggested order:
1. [ ] Matter Q&A and matter summaries, with source links and explicit uncertainty.
2. [x] Launch the Drafting workspace with editable matter drafts, independent version history and AI rewriting.
   - [ ] Add filing as document versions, firm templates, letterheads and drafting preferences.
3. [ ] Correspondence and email drafting, with review before sending.
4. [ ] Document summaries, extraction and comparison.
5. [ ] Chronologies, issue lists, missing-information checks and next-action suggestions.
6. [ ] Precedent and firm-knowledge retrieval with access controls and provenance.
7. [ ] Legal research integrations and citation verification against authoritative sources.
8. [ ] AI-assisted Quick Add and workflow preparation with previews and explicit approvals.
9. [ ] Firm Intelligence for authorised operational reporting.

**Exit criteria:** AI outputs are auditable, editable and source-grounded; no legal citation or firm fact is treated as verified without evidence; high-impact actions require human approval; quality is evaluated on real workflows before broad release.

## Phase 4 — Connected mobile application

**Objective:** Extend the same LegalOS platform to a dedicated mobile experience.

- [ ] Define mobile product requirements and supported iOS/Android stack after reviewing the shared API/service architecture.
- [ ] Reuse the same identity, firm membership, permissions, matter ethical walls and audit model.
- [ ] Build mobile navigation around search, matters, documents, tasks, calendar and LegalOS Intelligence.
- [ ] Add voice input and conversational assistant with source-grounded answers.
- [ ] Add document preview, scan, upload, download and secure offline boundaries.
- [ ] Add mobile Quick Add for notes, tasks, reminders and time entries.
- [ ] Add privacy-aware notifications and biometric/device security options.
- [ ] Design safe hands-free/vehicle use: voice-first, minimal distraction, defer consequential approvals and never encourage interaction while driving.
- [ ] Test lost-device, session revocation, offline cache, attachment and notification privacy scenarios.

**Exit criteria:** Mobile is a secure client of the same platform, not a second database or a shortcut around desktop permissions.

## Phase 5 — Commercial readiness and scale

- [ ] Firm onboarding, migration/import tools and guided setup.
- [ ] Subscription/billing architecture and tier/usage entitlements.
- [ ] Support, documentation, training and customer feedback process.
- [ ] Service monitoring, alerting, backups, disaster recovery and incident response.
- [ ] Performance/load testing with realistic firm and document volumes.
- [ ] Enterprise options for dedicated isolation, storage, residency and contractual requirements.
- [ ] Integration marketplace/catalogue and provider lifecycle management.
- [ ] Independent penetration test, privacy review and legal/vendor assessments.
- [ ] Release management, staging/production separation and rollback procedures.
- [ ] Public launch only after the production-readiness checklist is signed off.

## Immediate next priorities

1. Complete the route-by-route usability review with access to the actual authenticated application; identify the highest-friction screens and workflows before attempting a broad redesign.
2. Improve the primary navigation, Today dashboard and shared page patterns based on observed confusion, while preserving working behaviour.
3. Validate the complete enquiry → client → matter → task/calendar/document → time → invoice/payment workflows with synthetic firm data.
4. Complete the Document Centre security and integrity gaps: adversarial ethical-wall tests, trusted server-side verification/quarantine, malware scanning, OCR/search and independent object backup/restore.
5. Establish an isolated staging project in an approved region and resolve Australian data-residency and provider requirements before real client data.
6. Complete small-firm onboarding, firm switching, membership lifecycle and essential email/calendar integrations where they remove repeated administration.
7. Reassess LegalOS Intelligence only after the core experience and document-processing boundaries are dependable.

These priorities should be re-evaluated against the live code and current handover before every substantial development session. Do not mark usability work complete without real-user evidence.


- [ ] Implement and test independent encrypted database and Storage object backups, then complete a restore drill. Runbook: `docs/operations/BACKUP-AND-RESTORE.md`.

### Matter workspace · Brief builder

Implemented in source for owners and solicitors. Arrange current matter PDFs, select page ranges, customise exhibit titles, add cover instructions and assemble a linked working PDF. Local plans support resuming work with version review. Next test with synthetic accounts on two sides of an ethical wall, including mid-build revocation. Prioritise isolated processing, multilingual cover fonts and controlled retention before shared plans or external distribution.

### Collections and matter registers

Implemented in source and covered by local tests. See [the workflow guide](COLLECTIONS-AND-REGISTERS.md) for receivables, statements, reminder drafts, cross-page evidence search and matter document linking. Next validate the hosted PostgREST relationships, nested payment counts, literal filter quoting and browser print output in an isolated environment. Larger ledgers need a paged or aggregate snapshot before lifting the current report limit.

### Chronology and PDF processing

Implemented [matter chronology](MATTER-CHRONOLOGY.md), dated notes, cross-page selection and checked CSV export. Brief parsing now runs in a cancellable worker. After a production build run `node scripts/check-brief-worker.mjs` with Node 24. Next test hosted worker policy, repeated cancellation, concurrent matter changes and report consistency across revocations. Add idempotent note creation and consider paged history for high-volume files.

### Practice supervision

Implemented the [practice review](PRACTICE-REVIEW.md) inside Tasks with cross-matter follow-up planning, member workload, shared due-time projections and checked CSV handovers. Next validate hosted embedded joins and ethical-wall changes, add a transactional retry key for checklist creation and support larger registers through consistent paged reports.

### Recorded time to draft invoice

Implemented [time billing review](TIME-BILLING.md), rate estimates, possible duplicate detection, atomic time allocations and source reconciliation. Prioritise hosted role and revocation tests, review of manual invoice history and an audited correction policy for voids and written-off time. Larger ledgers require server-side paging of allocations.

### Cost estimates and previous charges

Implemented [cost review](COST-REVIEW.md) with per-currency estimates, phase modelling, invoice search and proposed time comparisons. Next validate hosted invoice embeds under access changes, design versioned estimates with approval history and establish a controlled workflow for reconciling verified historical allocations.

## Internal estimate review

Implemented matter estimate history, version comparisons, reuse of assumptions and a pending review queue with independent decisions. See [Review costs](COST-REVIEW.md). Next, verify hosted role changes and competing decisions, paginate beyond the current query limit and design separate evidence of client consent.

## Estimate queue triage

Implemented server pagination, elapsed-time and currency filters, filtered counts and projected overruns in the pending queue. Follow up with stable cursor navigation for concurrent reviewers and independent pagination for long matter histories.
