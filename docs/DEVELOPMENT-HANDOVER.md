# LegalOS Development Handover

## 2 January 2027 — CRM pipeline qualification and configuration

### Final verification and next actions

- Final tested application/database fixture commit **`148be5833cca867b4b0c519d055d1bd8ae5c3fad`** passed [GitHub Actions run 53251805336](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53251805336): **210 test files, 1,341 tests**, lint, TypeScript, production build, independent staging-browser smoke, Deno checks, clean PostgreSQL migration replay and real access/rollback checks, and promotion to the staging branch. This following handover-only commit records the outcome; it does not alter the application.
- The exact main migration filenames and connected Supabase ledger matched **142 of 142** (five new CRM migrations; zero missing or extra versions). Live migration application confirmed; first-stage live rollback fixture passed. A later live fixture connection disconnected before returning a result; all registered CRM fixtures passed in the final isolated CI PostgreSQL test suite. No actual client data was intentionally read or modified. No Lovable authoring credits, external messages, paid resources or manual production deployment were used.
- Security advisor review found no new CRM-specific security warning; existing intentionally exposed SECURITY DEFINER public enquiry and conversion RPCs were flagged for review, not silently disabled. INFO-level foreign-key index suggestions remain; evaluate real workload before adding redundant indexes. No claim of production security certification or hosted signed-in end-to-end user validation.
- Significant features delivered: transactional version-aware pipeline configuration, stage entry requirements and targets, prospective movement history and internal follow-up rules; intake qualification, reported dates and hold/unsuccessful metadata; paginated communication activity with outcomes; private saved views and full pipeline receipt-cohort and current workload metrics; client contacts and their inclusion in conflict search, non-destructive duplicate groups, discoverable archived pipelines; direct client follow-ups with complete accessible task counts and matter access protection. Defaults preserve uncomplicated small-firm usage.
- Remaining decisions: safe reviewed client merge with complete cross-module reference inventory and tested rollback/audit semantics (duplicate review is not a merge); engagement/consent and verified legal deadline flow; combined enquiry activity/stage/task timeline and further reporting; broader conditional automation only after deliberate approval and provider/security review; signed-in hosted owner/solicitor UX tests with synthetic records; practitioner feedback. Do not rebuild completed modules or turn on outbound messaging automatically. Continue with those CRM gaps, not unrelated modules, if the owner asks to continue CRM development.


- Migration **20270102050247_crm_direct_client_followups** applied on connected Supabase. Tasks can be linked solely to a client without a matter or enquiry. The RLS-respecting complete client follow-up register includes direct client tasks and accessible matter tasks across all pages, with exact counts and pagination. Matter-linked tasks are not duplicated or exposed through the client link. Client profile now permits scheduling general follow-ups, uses the full authorised task register instead of loaded matter tasks, and shows exact open and overdue counts. Application commit `28b9fba54dd904afa01cf775f14e987510ff4254`; rollback-only `crm-direct-followups.sql` covers paging, direct tasks, completion, dual-link rejection, cross-firm links and restricted matter counts. The final integrated CI described above passed.

- Migration **20270102045734_crm_stage_history_follow_up_rules** applied on connected Supabase, with owner-configured, opt-in stage follow-up task generation and prospective append-only stage history. No rule is enabled by default, no outside communications are sent, and an existing incomplete rule-created task is not duplicated on stage re-entry. Tasks link solely to the enquiry, not a matter, and assign only to active enquiry owners. Entry names are stored as snapshots; dates prior to migration are not invented. Stage automation configuration and enquiry history UI connected in `24e1e845da152e1b974f53a18014fe47842bebe5`. Rollback-only `crm-automation.sql` covers opt-in rule execution, assignment, due time, same-stage edits, repeat entry, completed-task renewal, non-owner writes, fabricated history and tenant isolation. The final integrated CI described above passed.

- Migration **20270102035144_crm_client_contacts_duplicate_review** applied on connected Supabase. Firm-scoped additional client contacts with immutable client/firm linking, reversible archival, one primary contact and transactional version-checked saves; read-only duplicate groups by case-insensitive exact email and digits-only exact phone. This is a review tool, not automated identity matching or a merge. Client profile Contacts tab, add/edit/archive and primary-contact controls, register-wide duplicate review and archived-contact conflict search are connected in `eb87a8bbd971f9ea5a71177f69ef75e42d3b3c91`. The separate rollback-only `crm-client-relationships.sql` fixture covers attached contacts, primary replacement, stale writes, archiving, immutable relationship, no direct deletion, duplicate grouping and tenant isolation. The final integrated CI described above passed; do not represent duplicates as verified identity or contact designation as authority to disclose information.

- Migration **20270102013415_crm_intake_activity_saved_views_insights** applied and its exact migration ledger SQL recovered from connected Supabase. Adds structured intake, append-only communication metadata, private saved view RLS and aggregate pipeline insights. Type generator exposed nullable RPC arguments in three older local API intersections; their explicit local contracts now replace, rather than intersect, generated definitions. Structured intake and qualification, preferred contact, jurisdiction and reported key date, qualification and due-review filters, and paginated append-only activity with communication type, direction, outcome and actual occurrence time are connected in the CRM. A key date is not a verified deadline; activity is manual logging, not sending communications. Private saved views for clients/enquiries and the Insights tab are now connected (application commit `ebe531f1443178581e64815433a43b7960e582af`). Reports distinguish intake receipt cohorts from current across-all-dates workload; stage age excludes unknown historical dates. Saved views do not store search text. The new `crm-intake.sql` rollback-only fixture tests activity metadata, personal-view isolation and exact cohort/workload aggregation; check this commit's CI for results. Intermediate schema/type-fix commit `3bdd63a1263aff7c3270a898ab1ad41a403bc1ee` passed all checks and promotion in run 53237334347.

- Application commit `a6eae1ce606be1ba4fda68b4616ab4ec006dd6af` adds transactional owner-only configuration, compare-and-save version checks, prospective stage timestamps, target days, entry requirements, and reason/review metadata for stage movement. Legacy entry times remain unknown; requirements are enforced on stage entry, not retroactively. The existing conversion function and conflict clearance remain in place.
- Migration **20270102012951_crm_transactional_stage_configuration** explicitly applied and verified on connected Supabase project `lxrairlqtdyfdoasuytw`. The synthetic rollback-only `tests/database/crm-stages.sql` fixture passed against that database, including qualification, hold/closure validation, stale saves, role and firm isolation, and rollback. Generated database types regenerated using Supabase. No real client records were read or changed. CI run 53230011339 identified that the first migration commit needed its version listed in this handover; this follow-up records it for the migration ledger check.

## 1 January 2027 — Focused CRM development

Base main d52c5f1a51f26236d34094ddc11767a314d98186. Final application commit **963fac1924950644ed7384d154cf2140bc5a8e06** passed [GitHub Actions 53123318455](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53123318455): **209 files, 1,336 tests**, lint, TypeScript, production build, independent staging-browser smoke, Deno checks, PostgreSQL migration/access tests and promotion to staging branch. The preceding commits were 81c05a598ef0242bf48baaed6e34dc93472e7a78 (first CI exposed two test-only nullable mock assertions; corrected in the next commit), 850f82fc062f80bbd82a71149283bc098c338dbb ([all checks passed](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53122594825)), and 0e18a58e5b13a58d2abe33a059d3ec6baae6526c ([all checks passed](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53123001316)). This following handover/test-only commit adds a repeatable rollback-only CRM database fixture, links it into the existing verify harness and updates the design/roadmap; check its own CI result. The first fixture CI run 53123663442 caught an invalid rollback-check dollar delimiter; the follow-up fixes it and the exact corrected fixture was rerun on live synthetic Supabase successfully.

- CRM opens on active enquiries. Board and list use the same firm-scoped, server-filtered independent client and enquiry registers, stable ordering/pagination, literal punctuation-safe search, exact matching and whole-pipeline quick-view totals, stage/source/owner/practice/priority/conflict/status filters and loaded-only CSV with clear scope. Stage counts show loaded cards; offset pagination is not a transactionally consistent snapshot across concurrent inserts.
- Follow-ups due reflects actual incomplete linked tasks, independent of the separate receipt-age view. Show next incomplete task and consultation date; assign follow-up tasks, refresh linked registers and task/dashboard/calendar caches. The old age-based helper remains for existing consumers/tests, not the new CRM register. No automated call, email or conflict determination.
- Client conversion retains existing atomic conflict-clearance workflow; searching and paging existing clients no longer depends on the loaded client register. Quick owner/mark-contacted actions update only their intended columns, and the enquiry editor, quick actions and stage movement reject stale writes; converted enquiries are protected from non-success moves within these server actions. Do not treat this as a new universal DB stage-transition constraint.
- Client profiles open immediately on creation, return after editing, show original linked enquiries, direct client and matter documents via the existing secured document-register RPC (no unfiltered fallback), and searchable paginated activity with optional actual occurrence time. The document links open Document Centre through its existing authorized record access. Matter-linked client follow-ups can be assigned to active firm members. General client tasks without a matter remain future work.
- Main changed crm.functions.ts, crm-utils.ts, crm-workspace.tsx, client-profile.tsx, crm-register.test.ts, client-profile.test.tsx, client-activity-pagination.test.ts, task-refresh.test.ts and CRM-DESIGN.md. New behavior tests include server membership, search, paging, task filters, client-document fail-closed checks, targeted mutations, assignment and component-level original enquiry/document/activity journeys.
- Live Supabase project lxrairlqtdyfdoasuytw: checked actual CRM and task composite FKs, relevant index metadata, select RLS, update timestamp/audit triggers, client document relationship and existing invoker register RPC grants. All **137** repository migration filenames matched the live ledger, with no missing, extra or duplicate versions. No new migration or permanent DB writes. Live rollback-only synthetic QA verified direct client document + restricted matter document for owner, restricted matter excluded for solicitor, unrelated client exclusion, actual overdue task vs 48h receipt age, cross-firm enquiry/task denial and fixture rollback. Reproducible in tests/database/crm-register.sql. This verifies SQL/RLS/register RPC behavior, not the complete authenticated PostgREST/browser flow. No real client data used, no Lovable credits spent, no paid resources added.
- Staging branch promotion to 963fac passed but the Render deployment hook remains missing; live hosted revision and new signed-in CRM layout/workflows have not been verified. Local working tree was unavailable; GitHub Actions served as build/test environment. Do not claim live production or practitioner readiness.
- **Next priority: CRM only until the owner redirects.** In order: signed-in synthetic browser QA for owner/solicitor including mobile and larger datasets; configurable intake/stage requirements, reasoned closures/on-hold/deadline tracking and actual stage duration; linked communication outcomes/timeline and direct-client follow-ups; business/client contact relationships and safe reviewed duplicate merge; saved views and referral/conversion analytics. Reuse current CRM code; avoid rebuilding working modules. Keep firm/matter isolation, privacy and small-firm ease of use central.

## 1 January 2027 — Draft review output and Word import integrity

Base application 5fd72330c894518c18d6b8cd10111f9d0855597f. [Base CI run 53089467299](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53089467299) passed web, database and promotion jobs; staging and main matched. Promotion logs explicitly warn that RENDER_STAGING_DEPLOY_HOOK is missing, so the live revision is not verified. Supabase project ACTIVE_HEALTHY in ap-northeast-1; existing ledger through 20261230231826, no migration or other hosted data change. Keep synthetic-only.

- Draft review output now asks for confirmation before exporting current text when pending changes or comment threads exist, including app Word/PDF/TXT and clean copies. Word snapshot is captured before lazy loading the exporter. Native browser printing does not use this confirmation.
- Word import warns about omitted comments, hidden text, non-preserved hyperlinks, custom styles, tables with pictures, asymmetric margins and alternate or truncated headers/footers. It handles higher-numbered default running-text parts and explicit non-hidden runs, preserves hyphen characters and rejects unsupported structural revisions and fields/content controls.
- Changed revision-engine, draft-ribbon, draft-tools, drafting.test, word-import and word-import.test plus this handover and drafting register. Application commit 37670ecb849d511d9b477efec00f3eccf2431a71 passed 1,316 tests, lint, production build, staging browser smoke and PostgreSQL replay/isolation in [run 53115681294](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53115681294). Typecheck caught an unsupported test-selector option; the succeeding commit 333210f089a06a5a1f47480b71de6d561201bbf6 passed all three jobs in [run 53120291373](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53120291373). Render health returned 5fd72330c894518c18d6b8cd10111f9d0855597f after waking. Local checkout was blocked by the environment TLS certificate chain. No new infrastructure or provider charges.
- Hosted database QA passed a rollback-only fixture under actual authenticated role with random synthetic owner, solicitor and outsider identities: initial and idempotent saves, review payload and author round trip, historical read, stale revision rejection, cross-firm denial, grant revocation, staff demotion, anonymous RPC and direct table denial. A first attempt reached the direct-access check and failed because the schema was inaccessible; changed the assertion to an actual denied SELECT and reran successfully. Verified all temporary principals, firms and drafts were rolled back. Committed reproducible tests/database/draft-review.sql and linked it from the existing verify harness. Final application/test commit 34c432b5bf116ef89296cf6841b78dcbf8d10f2b passed [run 53120630355](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/53120630355): 207 test files, 1,316 application tests, lint, TypeScript, production build, Chromium staging smoke, edge-function checks, database replay and promotion. All 137 repository migration filenames precisely match the live ledger. Staging branch matched the tested commit; deploy-hook secret missing warning remained. The following handover-only commit does not change application code. This checks hosted SQL/RPC boundaries, not the hosted browser flow or truly simultaneous saves.
- Next: confirm live staging hook setup privately, verify hosted signed-in two-user browser save/revocation/role workflows; authoritative reviewer identities; desktop Word and PDF mixed-document fidelity; then section layout and page-local footnotes. Keep scanner and AI provider work paused.

## 1 January 2027 — Vertical pages and document review

Application commit 99790612e65401cf39c255a39e8d37e0f74c045c. Check Actions and staging health on the containing main commit. No migration. See [register](DRAFTING-CAPABILITIES.md).

- revision-engine and revision-panel store adjacent body block changes and mapped comments in the existing versioned draft. Review labels are client metadata. Paper settings and evidence links are outside tracking. Review data counts toward the 240,000-byte limit.
- draft-fields, field-panel, draft-pages and Word import/export handle references and notes. Contents page numbers use screen layout. Word gets linked entries and native notes. PDF groups notes at the end. Unsupported browsers use continuous editing. Resolve edits before sharing as exports include proposed text.
- Local suite passed 1,305 tests, plus 46 focused tests after adding reopen assertions. TypeScript, lint and build passed. Chromium fixture reached sheet 54 via contents on desktop, phone and tablet. Checked long PDF order and comment exclusion, DOCX download and save with mocked account and persistence.
- Pending hosted solicitor and owner save/reopen, stale version and role revocation checks, desktop Word comparison and Safari fallback testing. Tracked Word input remains blocked. Do not assume native revision or comment exchange.

## 1 January 2027 — Word feature implementation

Application commit 65e2e74bead2d21d26d5fe96736ed82d05d9e21d. See the [capability register and acceptance gates](DRAFTING-CAPABILITIES.md) for limitations. Verify Actions on the containing main revision before deployment.

- Drafting components, paper and draft schemas, import/export, editor route and legal templates changed. Added reference and accessibility checks, formatting and navigation, template search and copy, scoped replacement, paper sizes, nested numbering and DOCX fidelity tests. Custom font sizes use half-point steps.
- Local suite passed 1,297 tests. Focused tests passed 78 after the font update, TypeScript and lint passed. The Chromium fixture under tests/browser/draft used mock account and save handlers. All three viewports passed, desktop generated a Word download and a 53-page PDF with 900 ordered paragraphs. Recheck full hosted save and reopen as an authorised solicitor, verify restrictions after demotion, and compare in desktop Word.
- No database migrations, provider, storage, scanner or AI engine changes. Hosted Supabase was not modified or revalidated in this increment. Upgrade clients together because earlier draft validators may reject new attributes. Test complex lists, tables, missing fonts and drafts close to the 240,000-byte cap. Reference suggestions are heuristics and are not legal verification.

## 1 January 2027 — Drafting, firm oversight and billing

Application 953f34356c18f080bf959b12af612552a7e7b277 · [GitHub checks](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52977257749).

- DraftPages, DraftCanvas and drafting.css default to continuous editing. Layout opens A4 for margins and running text. A temporary Chromium fixture rendered WritingDesk with mocked account services at 1366×768, 768×1024 and 390×844. Reached paragraph 150, toggled panel and focus, fitted A4 and jumped to page 3. Check signed-in save/reopen, print and mobile keyboards on devices next.
- FirmOverview no longer requests raw audit events. The generic firm records endpoint excludes them. Owners can review recent events under Settings → Audit & compliance → Firm activity. Verify access after live role changes.
- Billing filters and CSV operate on loaded invoices. Amounts in CSV use decimal strings with a separate currency column. Reconcile partial payments against a multi-currency ledger before rollout.
- secure-response.ts adds HTML cache and resource controls. Render adds frame protection. Local checks included 1,262 tests before final edits, 77 focused tests after edits, tsc, lint and staging Chromium. Check final CI and deployed SHA independently. No migrations, scanner or AI changes.

## 1 January 2027 — Authentication layout

Application 2b40fdda4f68dfab1bc5c2c04b56854e4aa11af0 · [GitHub checks](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52973859640). auth-screen.tsx and auth-screen.css centre the form over independent motion layers. tests/browser/staging.cjs checks centring and overflow at 320, 390, 768 and 1440px, mouse movement, pause, reduced motion and touch. Fixed touch pointer leave resetting the background. Local Chromium, 1,259 tests, typecheck, lint and production build with target assertion passed. No authentication logic or Supabase changes. The owner reports Render working. No live revision verified in this session. Existing staging code screen remains separate.

## 31 December 2026 — Render Blueprint and family evidence

Application 67fd8c23ca161215d2d737b9b92cab9d2d6e6a52 and workflow 3c1df525f6d9d739a1a2dcea41ff9c0110365645 passed [both jobs](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52951138425). Local 1,259 tests, TypeScript, lint, production build and Supabase target assertion passed. The final full rerun resolved a mixed-source result while editing. The private daily briefing smoke used a real local model with simulated records.

- render.yaml, scripts/staging and tests/browser/staging.cjs implement a gated Node deployment. Render schema validation and local and CI Chromium tests passed. Nitro middleware needed explicit asset handling. The login screen identifies the build and the root release notice handles stale tabs without auto-refresh. GitHub checks include this browser test.
- No Render account connected or hosted service verified. Follow [STAGING](STAGING.md) before claiming deployment. Check normal sign-in, recovery callbacks, revision changes and access control after provisioning. The gate blocks non-browser integrations. The Free plan can sleep and has usage limits.
- Updated firm-evidence and case-search with role-pair tests. Search variants describe possible wording. They do not establish identities or facts. No paid inference enabled. Hosted matter-index v38 remained active with JWT verification. Ledger unchanged at 137 migrations through 20261230231826. No migrations applied.

## 31 December 2026 — Preference lists, sign-in and mixed PDF performance

Application d5a683dec366d7a2ef79730a8d1e1c31c42e2685 passed [GitHub checks](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52916117533). Local 1,255 application, 19 Deno and 32 intake tests passed. Fixed an outdated field-type assertion and reran the suite. TypeScript, Deno check, lint, production build and target assertion passed.

- auth-screen and styles cover sign-in, registration and reset. A clean Chromium session checked 320, 390, 768 and 1440px layouts, visibility toggle, pause and reduced motion with a test build. No credential submission. preference-list, settings-fields and firm-configuration-settings preserve stored strings and save/discard protection. Settings tests cover retries, conflicts, duplicate entries and pasted lists. Private release35 served the new sign-in markup and verified JavaScript asset. Confirm real owner save and reload next.
- case-search, firm-evidence and matter-search use explicit role order for two retrieval variants and show wording clues. No identity inference from pronouns. Test with hosted retrieval and a restricted member before relying on real-world recall.
- Supabase had 137 migrations through 20261230231826. No schema change. Found v35 with gateway verification disabled, restored JWT verification on v36 and compared all eight files. A later sync published v37 with JWT off again. Commit f74d3bb4af40e545c58166bf3b079eb7e3fb9d8e explicitly sets verify_jwt in supabase/config.toml. Observed synced v38 with JWT enabled and all eight files matching. Check authenticated retrieval and worker dispatch after rollout. Updated index, pdf, passages and check-large-pdf. Local checks verified exact text and scan positions on two 8,000-page PDFs (67 reads for four scans and 103 for 102 scans). See MATTER-AI-HOSTED for reproduction.
- Local ClamAV supervised drill with simulated storage verified 15,000 synthetic files totalling 453,890 bytes in 129.44s. Small-file drill only. Hosted quarantine had one enrolled firm and no verdicts. No persistent hosted scanner, uploader or permanent model host was provisioned. Keep synthetic-only and run a hosted canary when those hosts exist.

## 31 December 2026 — Hosted evidence, private generation and OCR

Application 7012184b6336f8be389e8f5a292143b1fc367311 passed both [checks](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52913064156). Passed 1,249 application tests, 19 Deno tests, typecheck, lint, production builds and target check. Private release34 served /ask and the expected JS asset. No public release or schema changes.

The private daily briefing smoke test with simulated records timed out once. After retiring stale CPU-bound releases 27 and 32 it passed unchanged. Monitor latency before provisioning a persistent model host.

Before the web update, signed-in Ask LegalOS excluded page 100 from a separate matter and found LegalOS-QA-200.pdf page 100 in its own matter. Loopback Qwen quoted S1 correctly but hedged about visible text. search.server now requests the quote first. Recheck wording in a fresh authenticated run. case-search adds bounded issue searches and matter-search explains the evidence links. Tests stub ranked hits, so real-world recall remains unmeasured.

Fixed Brotli wire versus decoded length mismatch in matter-index/assets with regression coverage. Verified all eight hosted v34 files and JWT enforcement. See MATTER-AI-HOSTED for large-fixture.py and check-large-pdf.ts dense mode. Local 8,000 pages included 102 clean scans, 204 reads and 2,103 batches. No hosted bulk transfer. Next provision the isolated scanner and uploader, repeat under restricted access and benchmark degraded scans. Keep synthetic-only model and quarantine controls.

## 31 December 2026 — Large PDF related wording

Application a60a347f6bb4396a9288ad3619b60ab288f4431f passed both jobs in [run 52910786377](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52910786377). Local and CI suites passed 1,244 tests. TypeScript, lint, builds and Supabase target assertion passed. Extended bundle-reader, bundle.worker and bundle-search with an optional local related-wording search. Reused role and denial cues. Added bundle-search tests and extended scripts/matter-ai/check-bundle.mjs. The built worker found the paraphrased passage on page 7,999 of a generated 8,000-page PDF, reported the gap at 2,777 and detected the notice discrepancy. Private release33 served /ask and the updated reader asset. No new authenticated browser run.

The previous release 14e840a also passed CI. The hosted read-only aggregate showed only one matter with current files, the prior conflict fixture. No schema or data changes, purchases or public release. Next test a separate conflict-free hosted fixture with an eligible file and linked task, verify with a restricted user, measure mixed OCR recall and provision scanner and uploader hosts before hosted intake.

## 31 December 2026 — Private model and evidence coverage

Application ed436827323e1d24144c5a699d20cd1fbddacbbb passed [CI 52865861245](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52865861245). Local 1,240 tests, 93 focused tests, lint, typecheck after correcting a fixture, production builds and target assertion passed. Replayed 137 migrations and checked the 15,000-document database fixture locally. The 8,000-page test exercises selection from synthetic candidates, not file ingestion.

Extended scripts/matter-ai/chat.mjs and gateway.server with opt-in structured loopback support. Reused the existing pinned Qwen worker, access checks, grounding and retrieval. Added check-structured.ts and updated check-chat.ts for quota simulation and a separate --daily smoke test. Real inference passed the direct citation, conversation, assessment and reviewed daily tests with simulated Supabase transport. Initial worker was killed under memory pressure during concurrent builds. Restarted with reduced temporary storage and ran inference separately. Release32 uses the synthetic firm and temporary loopback model on port 8766. See [operations](MATTER-AI-HOSTED.md) for restart steps.

Changed case-search, search.server, matter-search and daily.server to diversify selected evidence, show pass coverage, reject inconsistent chunks and retain conflicting accounts. The signed-in Testing session on port 3000 returned eight synthetic matches. Two matter briefs opened independently. Verified conflicting interview times and a proposed reconciliation checklist on release32. No task approved. The hosted conflict correctly blocked generation. No hosted model answer verified on a conflict-free file. No Supabase migration, public release or paid provider. Hosted aggregate showed one active member and no staff.

Next verify generation with an eligible hosted task and clean document, arrange a restricted test account, benchmark real long PDFs, validate larger model quality before any external deployment, and provision scanner and uploader for the hosted canary.

## 31 December 2026 — Cited daily briefs and cross-record checks

Application commit 66793929d07f721c62fb7cf60e232cd43760ea7d. [GitHub run 52863464869](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52863464869) passed both jobs, including all 1,236 tests, typecheck, production build and PostgreSQL access tests. An earlier full run overlapped the reference matcher edit and failed its new test. The clean local rerun passed 1,236 tests. Lint, Supabase build target and 37 focused tests passed.

New daily.ts, daily.functions.ts, daily.server.ts and daily-review.tsx integrate with workspace, firm-assistant and action-plan. Reused dashboard samples, search.server, gateway grounding, rate limits, access receipts and the approved checklist flow. Select a matter from Ask or a search result. Check the evidence before generation. Each brief must cite both a document and an operational record. The browser passes the reviewed digest, never the source list. Calendar matches and change wording are leads for verification. See [hosted operations](MATTER-AI-HOSTED.md).

Private release31 served /ask and daily-review JS on port 3000. Chromium exercised consent and navigation using mock records at 320, 390, 768 and 1280 px. Provider tests used simulated responses through the structured adapter. No live model call, signed-in hosted test, public release or Supabase change. The private preview has no configured structured model.

Next verify owner and restricted accounts on hosted synthetic data, configure an approved structured model and benchmark citations, test retrieval recall against large files, then expand reviewed calendar and communication actions. Separate scanner and uploader environments remain outstanding.

## 31 December 2026 — Daily briefing and action approvals

Application commit 4d01a650b33e8bcd72a9f9c51a556b3558221380 updates workspace, firm-assistant, assistant.css, workload, day-brief, day-plan, action-plan and actions.functions. Reused the dashboard, scheduling helpers, matter search and atomic task batch. Ask now displays a time-stamped daily briefing, opens priority queues and restores queue follow-ups. Select Plan actions or ask for a checklist after a matter search. Multiple matters require a choice. Decisions are explicit and personal to the approving owner or solicitor. See [hosted operations](MATTER-AI-HOSTED.md) for retention, retries and visibility.

Migration 20261230231826 ask_actions applied to the sole synthetic Supabase project. Verified exact ledger SQL, blocked anonymous execution and tested authenticated approval, repeat approval, decline, task visibility and receipts inside a rolled-back transaction. Local replay covered 137 migrations, 76 definer signatures, a 15,000-document search fixture, role denial and concurrent access revocation. Updated tests/database/ask-actions.sql, verify.mjs and definers.json. GitHub [run 52861181154](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/52861181154) passed both jobs on d71e53c2c513688288b739f231813cd7123909d0 with all 1,220 web tests. Typecheck, lint, production builds, target check and 28 focused tests passed. Mock Chromium exercised approval at 320, 390, 768 and 1280 px. Private release30 served /ask and action-plan JS on port 3000. No public deployment or signed-in hosted browser verification.

Next verify sessions with an owner and restricted user, define decision retention, add source-linked briefing items and evaluate cross-record follow-ups. Provision separate scanner and uploader before a hosted canary. No purchase made.

## 31 December 2026 — Private Ask history and evidence review

Code 38fb17e adds Ask History to the popup and /ask. Users preview and explicitly save up to six questions, then search, restore or delete that copy. Results are fetched on rerun. Saved questions may themselves contain privileged information and stay private to the active user in that firm until deleted. They have no matter association or automatic expiry. Matter AI has its own persistence and visibility rules. Search covers accessible questions, answers and matter titles. Resume rechecks access and fetches up to 100 recent turns in the chosen thread.

Migration 20261230121236 (ask_history) was applied to the sole hosted synthetic Supabase project. Verified ledger SQL, RLS and anonymous exclusion, and exercised authenticated save, search and delete with rollback. No separate staging project. Local replay of 136 migrations passed with the 15,000-document fixture, permission changes, pagination and stale evidence tests. 1,214 web tests passed, followed by 37 focused tests including an additional thread switch test. Typecheck, lint, production builds and Supabase target check passed. Mocked Chromium exercised popup expansion and history at 320, 390, 768 and 1280 px. Private release28 served /ask and the history asset on port 3000.

Firm review groups by matter ID, ranks reference and wording clues and links discrepancies back to returned excerpts. OCR stays outside chronology and conflict analysis. Review drafts require human action. No firm-wide provider call. Verify hosted signed-in owner and restricted sessions and agree retention policy before extending to client data. No public release. Scanner and uploader hosts remain outstanding.

## 30 December 2026 — Ask workspace and import budgets

Code 4ed2bf2 adds a local transfer-size check and download estimate to scripts/intake. See [managed intake](operations/MANAGED-INTAKE.md). Code c1fa995 adds /ask, AssistantSurface, the header shortcut, a refreshed firm assistant, workload intent parsing and authenticated task, matter and enquiry lists. Workspace owns the session so expansion retains questions. Firm search remains ephemeral. Matter AI uses its existing persistence and review path. Counts come from the visible dashboard snapshot. Live queues fetch up to 30 rows using the caller's session and active firm membership.

1,206 web tests and 32 intake tests passed. Typecheck, lint, production build and Supabase target assertion passed. Chromium tested a mocked assistant at 320, 390, 768 and 1280 pixels, including popup expansion, text scope, result retention, draft retention and reset. The private release27 /ask and JS asset responded on port 3000. No signed-in hosted browser tests or public deployment. No migrations or hosted configuration changes. Check final CI on main.

Next verify signed-in popup expansion within a real router session, restricted user queues, navigation to older records, and billing visibility. Continue with private conversation retention controls, audited actions and workflow approvals. The scanner host, separate uploader and hosted transfer remain outstanding. No purchase made.

## 30 December 2026 — Continuous intake and Ask LegalOS

Code 1a7d001 adds the scanner worker, Linux service template, transfer command, drills and intake tests. Follow [managed intake](operations/MANAGED-INTAKE.md) on separate scanner and uploader hosts. The hosted aggregate check returned one enrolled synthetic firm, zero versions and no verdicts. No credentials for those hosts were provisioned, no production uploads attempted, no migration or policy changes. Keep quarantine on.

Code 732a352 adds firm-assistant and sidebar entry, scoped question handoff to matter-search and editable Quick Add task proposals. Firm search keeps six turns in memory with explicit refinements. The browser clears them when closed, hidden or idle. Record discovery and optional indexed text retrieval run independently. No firm-wide provider prompt or automatic writes. Scoped Matter AI follows existing access, saved conversation and generation controls. Review task titles manually, including dates and names. They are not resolved into fields automatically.

Checks passed locally for 1,196 web tests, 31 intake tests, TypeScript, lint, build and target assertion. The isolated marker test caught both controls. With fresh official ClamAV definitions and simulated Storage, the bounded transfer drill verified 15,000 tiny text files totalling 453,890 bytes in 46.98 seconds including serial and four-worker readback. This is not hosted throughput. The service passed unit file verification but was not installed. Release26 served the updated bundle on private Cloud port 3000. Public deployment and signed-in multi-role testing remain open. Check GitHub Actions on the final documentation commit.

Next run a hosted one-file canary on isolated hosts, verify blocked and clean outcomes, then scaled transfer and restore. Exercise restricted members, firm switches, ambiguous queries, provider citations and task approval on signed-in sessions. External integration credentials and a separate production environment remain outstanding.

## 30 December 2026 — Settings and notifications

Code 5f8b67b changes the Settings route, firm settings and configuration forms, intake error handling, workspace bell, firm server functions, styles and regression tests. The settings directory hides owner tools for ordinary members. Search recognises field labels, and configuration editors protect edits from query refreshes. The bell uses saved category preferences. Its document count includes visible records created in the previous 24 hours, fetched only when opened. No database migration or hosted configuration change.

Local checks passed with 1,186 tests, 39 focused settings tests, TypeScript, lint and production build with target assertion. Chromium measured nine rendered fixture views at 320, 390, 768 and 1280 pixels. No authenticated hosted saves exercised. Verify CI against the final documentation commit.

Next verify owner and staff behaviour in two synthetic sessions. A refresh can detect conflicting edits, but simultaneous writes still need atomic revision checks. Security and retention policy records do not enforce their contents. Workflow automation, external notifications and review services remain separate work.

## 28 December 2026 (Sydney) — Mandatory quarantine and evidence search

Code 8eb74ac and b0b60b4. Release24 served /documents on Cloud port 3000 with hosted retrieval enabled for the synthetic firm. Verify final CI against the pushed documentation commit. No public web publish.

- Applied 20261229001500_browser_quarantine.sql on the synthetic Supabase project after disposable PostgreSQL tests and a rolled-back hosted rehearsal. No separate hosted staging target was available. Verified exact ledger contents, private grants and both reservation paths. Enrolled the one synthetic firm at the owner's request. No pending uploads at activation. Existing available files were left unchanged.
- Document Centre, Quick Add and firm.functions handle pending and blocked verdicts. Use version history to check and release. scripts/intake/managed.py recognises browser formats. scripts/operations/quarantine-health.sql returned one enrolled firm, zero jobs and no verdict. Keep new uploads held until a dedicated scanner is connected.
- Firm evidence search now explains matches and filters OCR and potentially disputed wording. Hosted SQL check with a synthetic vector returned current available sources only. No live model benchmark.
- Local checks passed 1,173 app tests, 24 intake tests, types, lint, production build and target check, 135 migration replay, replacement-object rejection and 15,000 document search. Official-signature ClamAV drill verified 15,000 small streams with simulated Storage in 53.12 seconds.
- Outstanding work includes a separate credentialled scanner and uploader, live canary then hosted bulk transfer and readback, signed-in release testing, off-site recovery and public web deployment. See [operations](operations/MANAGED-INTAKE.md). Do not use confidential files.

## 28 December 2026 (Sydney) — Filing review, scanner recovery and conversational page navigation

Application changes de18c00, 3c53c3f and a7a5b7d. Release23 served the updated Node build at /documents on private Cloud port 3000. Lovable still reported unpublished and out of credits. Check GitHub Actions on the final documentation and CI commit.

- Applied 20261228233000_report_exhausted_scanner_leases.sql to the synthetic Supabase project after a rollback rehearsal. Verified the exact migration statement, anonymous denial, authenticated grant, active third lease and expired lease with rolled-back fixtures. The scanner stays fenced. No separate hosted staging target was used.
- scripts/intake and tests/database/intake.sql cover inconsistent replay and final lease exhaustion. Run the local audit before a hosted canary. See [managed intake](operations/MANAGED-INTAKE.md).
- documents-workspace, filing-review, document-file-signature and filing-recovery now support local review, filtering, full UTF-8 validation, Office directory checks, bounded encrypted transactions and cleanup. Chromium recovered and compared 15,000 tiny same-name synthetic files in 16.9 seconds. CI now runs that scale check.
- case-search, search.server and matter-search resolve relative page references using recent questions and withhold generation on unresolved references. Check document identities when several PDFs share page numbers.
- Local verification passed 1,169 application tests across 191 files, TypeScript, lint, production build and target check, 23 Python tests and PostgreSQL replay of 134 migrations including 15,000 search records. A local ClamAV run with official definitions and simulated Storage verified 15,000 synthetic streams (453,890 bytes) in 61.66 seconds.

Outstanding work includes signed-in testing of the new controls, a dedicated scanner host, quarantine for ordinary browser uploads, real hosted transfer and verification, plus independent off-site recovery. No real client data.

## 28 December 2026 (Sydney) — Private deployment and scanner checks

Private Cloud port 3000 serves release22 from f856859, built with NITRO_PRESET=node-server. The default Cloudflare preset does not start a Node listener. Verified signed-in Today, three loaded matters, Drafting, Document Centre records and authenticated reload in Chromium. Public Lovable publishing remains pending.

The managed scanner now checks a benign control and EICAR as well as freshness. FreshClam supplied official daily revision 28224. Both synthetic PDF fixtures scanned clean locally. Intake checks reject incorrect credential scopes and support up to four concurrent readbacks. See [managed intake](operations/MANAGED-INTAKE.md) for the commands. Twenty intake tests passed. With official signatures and simulated Storage, the installed daemon drill verified 15,000 small text files (453,890 bytes) in 124.66 seconds, including four-worker readback. This is a local measurement only.

The local scanner is temporary. Hosted processing requires an isolated scanner with a service credential and a separate authorised uploader with an end-user JWT. Verify quota and a one-file canary on a dedicated synthetic matter before scaling. Ordinary browser uploads still need quarantine.

## 28 December 2026 (Sydney) — Hosted intake and AI safeguards

Code through ca37e6d integrates #96, cancels rejected request streams and requires both chat and drafting to reserve a shared generation slot. Deploy the web build separately. Keep #91 as a separate design experiment.

Rehearsed with rollback, then applied and matched the synthetic project's migration ledger to 20261228170000, 20261228180000, 20261228190000, 20261228200000 and 20261228210000. These lock objects during scanning, restrict upload operations and signed uploads, enforce AI quotas and require checksums before finalisation. Rolled-back probes confirmed owner upload access before scanning, locks during scanning, anonymous restrictions and rejection of request eleven. JWT verification is enabled on matter-index v33. An unsigned empty request returned 401 and the scheduler credential reached payload validation (400).

Local checks included the database restore drill, 15,000-row fixture, 16 intake tests, 18 worker tests, focused AI tests, type checking, lint and production build. Confirm release checks on the pushed SHA. Still verify signed-in workflows, real scanner operation, hosted bulk transfer and model dispatch with synthetic data.

## 28 December 2026 (Sydney) — Browser recovery and practice record discovery

Application commit `92623f9f1d63496753b87bdb58bce92aa6913f10`. See [browser recovery](operations/MANAGED-INTAKE.md#reload-protection-in-the-document-centre) and [discovery](MATTER-AI-HOSTED.md#practice-record-discovery). Changes include filing-recovery, DocumentsWorkspace, sign-out cleanup, global search, record and evidence components, search.functions, database and Chromium tests and CI. Check Actions on the following documentation commit.

Applied `20261228070620_workspace_discovery.sql` to synthetic lxrairlqtdyfdoasuytw after local replay and hosted transaction rehearsal. No separate hosted staging available. Verified ledger, authenticated owner eight matches and anonymous denial after application. No Edge deployment or web publication. Local 1,116 tests, lint, typecheck, build, 128 migrations, 73 definer checks, staff finance and draft isolation, restricted matter and cross-firm rejection, restore drill and Chromium reload checks passed. The local 15,000-document fixture returned Batch 15000.pdf first in 2,059 ms for record discovery. This was a database fixture, not a hosted transfer.

Next verify the signed-in web flow through interrupted Storage calls. Chromium exercised the recovery module with synthetic files, not a live filing. Interrupted creation requires review. Saved queues use a 12-hour tab key and 256 MiB limit. Search across business records is lexical with query expansion. Semantic search remains document-specific. Independent off-site backups, hosted scanner, browser quarantine and hosted 15,000-file verification remain outstanding.

### Combined verification

Merged 119 concurrent main commits through cf362991311695ef6a69d4c51c84066292a7745c in `267deceba65481d7940f47b25756bf73b09f6814`. The synthetic ledger ends at 20261228070620. The five later repository migrations from 20261228170000 through 20261228210000 still await their own rollout. The migration history test admits only the exact concurrent discovery path and Git blob between these recorded versions. Preserved all 132 files previously on main.

Combined local results were 1,139 application tests, 15 Deno tests, 27 Python tests, Chromium reload, TypeScript, lint, CI-target build and bundle check, 133 migrations, 75 definer checks and cold restore. Discovery took 3,676 ms on the 15,000-document fixture alongside application tests. The earlier 2,059 ms run used the pre-merge tree with no concurrent application suite. Neither is a hosted performance guarantee. Check Actions on this documentation commit.

## 28 December 2026 (Sydney) — Checksum metadata required for finalisation

Added repository migration `20261228210000_require_document_version_checksum_before_finalization.sql`. A pending document version can no longer transition to `available` unless its SHA-256 metadata has first been recorded. Added a PostgreSQL regression assertion that an uploaded object without recorded checksum metadata remains `uploading` and cannot be finalised. This is a completeness guard only: the browser still computes the digest, so it is not a server-side verification of the stored bytes. Managed intake independently compares the downloaded bytes with its planned digest before issuing a clean verdict.

This is the fifth repository-only migration after the last verified hosted synthetic ledger at `20261228013551`; the repository now contains 132 migration files through `20261228210000`. Do not apply it to the hosted project without an intentional migration rollout. GitHub Actions run **2006** passed both jobs, including the migration replay/RLS regression and application tests, lint, production build, bundle-target check, TypeScript, Deno and scanner checks.

## 28 December 2026 (Sydney) — Resumable upload acknowledgement and intake credential hardening

Tightened the TUS upload protocol handling in `src/lib/legalos/resumable-document-upload.ts`. Upload offsets now require a present, canonical decimal header and must be safe integers within the file size. A successful PATCH must acknowledge exactly the end of the chunk LegalOS sent; a partial, unchanged or unexpectedly advanced acknowledgement is rejected instead of being treated as confirmed progress. Authenticated create, HEAD and PATCH requests reject redirects, and returned/resumed upload URLs remain restricted to the configured HTTPS Storage origin and TUS path. Legacy v2 sessions are cleared, while v3 session identity is bound to the signed-in user, storage path and content digest. A further recovery fix now stops retries when a follow-up HEAD confirms that a previously submitted final chunk actually completed, rather than issuing a zero-byte PATCH. Tests cover exact chunk acknowledgement and completion-offset recognition.

The managed intake scanner now fails closed if the platform lacks `O_NOFOLLOW` rather than silently opening a secret file with weaker symlink protections. Secret files are opened by descriptor and checked for regular-file type, current-user ownership, a single hard link, private permissions and a 1–4096 byte size before reading. Tests cover the private-file case, symlinks, permissive modes, oversized files and missing no-follow support.

GitHub Actions run **1994** passed both jobs on the corrected preceding upload commit. The follow-up exact-chunk, no-follow and recovered-completion changes are in commits `a5d5387`, `4b4f51d`, `d148724`, `703a568`, `2b1500d` and `3c00f4d`. GitHub Actions run **2010** passed both jobs for the latest code and documentation state, including application tests, lint, production build, Supabase bundle-target verification, TypeScript, Deno, Python intake tests, isolated ClamAV rehearsal, migration replay and PostgreSQL/RLS tests.

These changes harden the existing authenticated upload and scanner-pilot paths. They do not make ordinary Document Centre uploads pass through mandatory hosted malware scanning, and the client-computed SHA-256 value is still not a server-verified digest. The managed intake scanner remains a separate synthetic pilot; no production scanner, real client data, hosted migration or deployment was enabled.

## 28 December 2026 (Sydney) — Distributed Matter AI request limits

Added migration `20261228200000_matter_ai_distributed_rate_limits.sql`. It creates private atomic counters for ten generation requests per actor per firm and 25 per firm per 60-second window. The RPC derives the actor from `auth.uid()`, checks active firm membership, owner/solicitor role and matter access before counting, and returns a generic denied result when a limit is reached. A denied actor request does not consume the shared firm allowance. Counters store only firm/user IDs and counts; no prompt or token content is retained.

The server-side drafting/assist path keeps the existing in-process guard and calls the database RPC only when `LEGALOS_AI_DISTRIBUTED_LIMITS=1`. If enabled, a missing RPC or database error fails closed. The flag is deliberately unset by default: the hosted synthetic project remains at 127 applied migrations through `20261228013551`, while the repository now has 131 migrations through `20261228200000`. Apply and verify the migration on the intended target before enabling the flag. No hosted migration was applied. Provider-wide quotas and token/spend budgets remain outstanding.

The isolated PostgreSQL suite tests two concurrent sessions for the same actor (exactly ten allowed), actor isolation, the shared firm ceiling, window expiry, cross-firm denial and suspended-member denial. GitHub Actions run **1982** passed both jobs, including the full 131-migration replay/RLS suite, application tests, lint, production build, Supabase bundle-target assertion, TypeScript and Deno checks.

## 28 December 2026 (Sydney) — Build-time Supabase target boundary

Added a Vite pre-transform around the generated browser client rather than editing the generated file. All Vite builds require `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; configured dev-server previews use them when supplied. Only Supabase `sb_publishable_` keys or legacy JWT keys with role `anon` are accepted. Secret/service-role keys, non-HTTPS build URLs, URL credentials/query strings and unverified generated-client source shapes fail closed. Explicit local development uses `LEGALOS_LOCAL_DEV=1` with a loopback `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. An unconfigured dev server retains the generated synthetic target, but a production build cannot silently fall back to it.

CI builds against `https://ci-legalos.invalid` with a dummy publishable key, then scans `.output` to confirm the configured URL/key are present and the previous hardcoded synthetic URL/key are absent. The helper has unit tests for URL/key validation and generated-source replacement. GitHub Actions run **1977** completed successfully: application tests, lint, production build, bundle-target assertion, TypeScript, Deno Edge Function check, migration history, isolated PostgreSQL/RLS replay, synthetic scanner rehearsal and restore checks all passed.

This is a build-time target guard, not a complete staging/production deployment setup. No production Supabase project, Australian region, hosting environment, live migration, provider key or deployment was selected. Real Lovable/hosted builds must now be supplied the two `VITE_*` values; a local production build without them intentionally fails. The current generated client still contains the synthetic fallback for unconfigured development only. The repository now contains 131 migration files through `20261228200000`; the hosted synthetic ledger remains at 127 applied migrations through `20261228013551`. The four latest repository migrations are not applied to the hosted project.

## 28 December 2026 (Sydney) — Signed upload capability restriction

Added migration `20261228180000_block_signed_uploads_for_managed_documents.sql` after checking the current Supabase Storage operation model. A signed upload URL is authorised at creation and its later upload bypasses RLS, so the legal-documents bucket INSERT policy permits only standard SDK uploads and authenticated TUS create/part operations; it rejects `storage.object.sign_upload_url`. Follow-up migration `20261228190000_limit_managed_upload_operations.sql` restricts object replacement to standard upload/upsert and explicit object-update operations, excluding move/copy. The test bootstrap models Supabase's operation-aware helper; database tests exercise signed-upload denial, supported TUS operation names and replacement restrictions. Added the new SECURITY DEFINER helper to the expected grant/search-path inventory.

The first full database run on the preceding commit replayed migrations but failed the SECURITY DEFINER inventory because the new helper was not yet included in `tests/database/definers.json`. That allowlist was added. Subsequent CI runs exposed two test assumptions, both corrected: uploading versions are intentionally hidden by SELECT RLS, so the regression test now checks the new write-state helper rather than expecting an authenticated UPDATE to succeed; and existing document-upload integration tests now set the Storage operation context inside their upload transaction. GitHub Actions run **1977** subsequently passed the full application and database jobs, including migration replay, RLS tests and the Deno check. No hosted migration or Storage configuration was applied.

## 28 December 2026 (Sydney) — Managed-intake scan/write race hardening

Found a lifecycle gap in managed intake: scanner claims did not move the intake row out of `pending`, so there was no explicit state fence for RLS-checked writes. Existing SELECT RLS already hides uploading versions from ordinary authenticated reads and updates; the more important bypass was signed upload URL creation, whose later bearer upload bypasses RLS. Added migration `20261228170000_lock_managed_intake_objects_during_scan.sql` to introduce a `scanning` state and serialize RLS-checked Storage writes against the intake row. Migrations `20261228180000` and `20261228190000` then block signed upload URL creation and restrict replacement operations. The app's standard small-file and authenticated TUS upload paths remain allowed. This does not add malware scanning to ordinary Document Centre uploads.

Expired scanning leases can be reclaimed after their five-minute deadline. The new lease fences out a stale worker, and finalisation also requires a clean verdict with no active lease. Added database coverage for pending/scanning/clean write-state decisions, signed-upload URL denial, accepted standard/TUS operation names, lease replacement, stale-worker rejection and clean release, plus source-level policy regression checks.

The first Deno CI check exposed a configuration issue rather than a worker type error: the nested `supabase/functions/matter-index/deno.json` enables `nodeModulesDir: auto`, but Deno was invoked from the repository root without an explicit `--config`, so it did not load that file. The workflow now passes the nested config path. GitHub Actions run **1977** completed successfully, including the Deno worker type-check, application tests, lint, production build, TypeScript and PostgreSQL/RLS jobs. No hosted migration, Storage policy, scanner configuration or deployment was applied.

No scanner provider, Australian hosting region, or production data approval is implied. The managed scanner remains a synthetic pilot, and ordinary browser uploads still lack the mandatory server-side verification/quarantine gate. Before deploying the signed-URL restriction, allow any previously issued signed upload URLs to expire; the policy prevents new issuance but cannot revoke an already-issued bearer URL individually. Confirm the target Supabase Storage version exposes the operation-aware helper and uses the documented operation names; the migration fails closed if the helper is absent.


## 28 December 2026 (Sydney) — AI gateway guard regression tests and environment separation review

Added `src/lib/legalos/ai/gateway.server.test.ts` to cover explicit provider selection/no silent fallback, the ten-per-minute per-actor generation window, expiry cleanup and the 1,000-actor in-process bucket cap. These tests exercise the existing guard; they do not convert it into a distributed or firm-wide quota. Shared limits across serverless instances remain a production requirement.

The generated Supabase client still contains literal synthetic defaults, but the Vite transform described in the build-time target section now replaces them for configured preview/build targets and fails closed on generated-source drift. The compiled bundle is checked in CI. This does not create separate staging/production Supabase projects or resolve the Australian hosting decision. Distributed actor/firm AI usage limits remain a separate production-readiness task.


## 28 December 2026 (Sydney) — AI architecture, backup and repository hygiene reconciliation

Verified GitHub Actions run **1936** for the previous filing/evidence hardening handover: both application and PostgreSQL/access jobs completed successfully. This confirms the tested commit through `4a8752951e09f98d9ab26b255606385567036109`; it does not automatically validate later documentation/repository-hygiene commits.

Updated `docs/ARCHITECTURE.md` to describe the actual synthetic hosted matter-index, OCR/page coverage, hybrid retrieval, firm evidence rechecks and drafting/generation boundaries instead of labelling all AI architecture as unimplemented. Marked `docs/LEGALOS-INTELLIGENCE-ARCHITECTURE.md` as a historical design record so its original limits are not mistaken for current deployment state. Updated roadmap checkboxes and notes to distinguish implemented synthetic indexing from the still-incomplete mandatory ordinary-upload scanner/quarantine pipeline. Updated the backup runbook's migration and project snapshot so the old 89-migration/zero-object snapshot is clearly historical and the later 127-applied-migration/four-object hosted synthetic inspection is recorded separately from the current 131-migration repository.

Repository hygiene: the tracked root `.env` contained only the Supabase project reference, URL and publishable client key (no service-role key, database password or provider secret in that file). Removed it, added ignore rules for local environment files and added a placeholder `.env.example`. The publishable key is designed for client exposure and is not a service credential; this change does not establish that the full Git history has been independently secret-scanned. Do not place service-role keys or provider/scanner credentials in the repository or any `VITE_*` variable.

No application code, migrations, hosted configuration, Supabase data or deployments were changed in this documentation/repository-hygiene pass. The earlier run 1939 associated with a roadmap commit was cancelled during the rapid sequence of subsequent commits; the later commits did not return a confirmed CI run when checked. A fresh successful CI run is still required for the latest default-branch state.

Next: confirm CI on the current head, review the actual hosted project against the updated runbooks, then prioritise the missing trusted browser upload gate and independent backup destination. Keep real client data excluded until those release controls are complete.


## 28 December 2026 (Sydney) — Confirmation error handling and retrieval regression coverage

Application change `8f06e0e0cb24cc8c2737df71c76f3c8a8f476380` hardens uncertain document-filing confirmation: if the follow-up database read also fails, the client receives a safe generic message rather than raw database/provider details. An upload still marked `uploading` retains its original retry error, and a matching `available` version with the expected digest is still accepted. Added regression coverage in `6ead2a2ee8366275159f0e2873168076eb81d57e` and `c401e6404c6677dd6e4f7a0ab6f63fdcae8a48e0`.

Added a firm-evidence access regression case in `5e5c76faf209a623db6d63770669d32b10d0c4b0` and corrected its shared test fixture in `538b402208a16664534a77f420929127bac4969c`. It checks that excerpts returned by the index are dropped when the document version or matter association has changed before the caller-visible recheck. Existing server-side filtering is unchanged.

GitHub Actions run 1935 was pending when this handover was written; do not treat these changes as verified until its test, lint, build, TypeScript and database jobs finish successfully. No migrations, hosted writes, provider changes or user-interface changes were made. The architecture snapshot was reconciled separately in commit `b1f6865a86d31150d69cc11ca4e5c3b50149199e`.

Next: verify CI, then design a threat-modelled durable browser filing queue before implementing persistence. Do not persist legal document bytes in browser storage without an explicit retention, encryption, device-sharing and cleanup model. Continue the synthetic two-session permission-revocation rehearsal when an authorised browser session is available.


## 28 December 2026 (Sydney) — Filing recovery and evidence access

Application commit `ef603d93dbce73cd8b415415e456628067b756e4`. Changed DocumentsWorkspace, filing-queue, FirmEvidenceSearch, firm-evidence, search.functions and tests. Same-tab initial filing retries keep the version and digest after acknowledged transfer. If finalisation fails, only a matching available version counts as confirmed. Queue state resets on user or firm change. Navigation warnings do not persist files across reloads. Creation or byte transfer responses lost before acknowledgement and separate replacement-version uploads still need recovery work.

Search now rechecks caller-visible document IDs, current versions, matter links and firm role after retrieval. Tests simulate permission changes. Local 1,113 tests, lint, TypeScript and production build passed. Check GitHub Actions on the documentation commit. Synthetic hosted lxrairlqtdyfdoasuytw still at 20261228013551, zero pending uploads and managed records on inspection. Authenticated owner SQL rehearsal using a fixed vector matched all 12 results to current records and rolled back. No migrations, web publication, hosted transfer or signed-in browser test.

Next verify browser interruption and role change with two synthetic sessions. Keep independent backup provisioning, real scanner operation, hosted transfer and durable browser intake open. See [roadmap](DEVELOPMENT-ROADMAP.md) and [search](MATTER-AI-HOSTED.md#firm-evidence-search).

## 28 December 2026 (Sydney) — Replica monitoring and scanner rehearsal

Application commit `deb09d51ed811c227ee5585789ba560da0d13923`. See scripts/operations, scripts/intake, scripts/recovery, the database restore drill, CI and the updated [intake](operations/MANAGED-INTAKE.md) and [backup](operations/BACKUP-AND-RESTORE.md) runbooks. Initial Actions run failed on the missing Ubuntu ClamAV 1.5 certificate directory. CI now installs clamav-base and ensures the directory exists. Check Actions on the follow-up commit.

Hosted synthetic lxrairlqtdyfdoasuytw inspection found four legal document objects and zero managed intake records. Latest migration 20261228013551 unchanged. No hosted writes, new migrations, web deployments or timers enabled. No configured independent remote, scanner credentials or uploader session available. GitHub integration cannot list Actions secrets. Next provision an approved destination, export trigger, independent key custody, supervised scanner and authorised pilot account. Verify an isolated hosted canary before scaling up. Browser uploads remain outside managed intake.

Passed 1,108 app tests, lint, build, TypeScript, 10 intake and 11 recovery tests, systemd user-mode syntax verification, 127-migration replay, 72 definer checks, 15,000-document SQL fixture and cold restore including deliberate replica corruption. A real temporary ClamAV daemon detected both custom markers. The local ledger drill with simulated API and Storage verified 15,000 tiny files (453,890 bytes) in 48.21 seconds. No official signature database or hosted throughput tested.

## 28 December 2026 (Sydney) — Managed import pilot and recovery replicas

Application commit `7e4d976cf52a9ca6146af35070680308344ec8c2`. See [managed intake](operations/MANAGED-INTAKE.md), [replica transport](operations/BACKUP-AND-RESTORE.md#verified-replica-transport) and the roadmap. Applied `20261228013551_managed_intake.sql` to synthetic lxrairlqtdyfdoasuytw after a rollback rehearsal. Rechecked ledger, owner preparation, retry identity and authenticated verdict denial after application. Both hosted fixtures rolled back. No separate staging, Edge changes, web publication or provider configuration.

Passed local 127-migration replay, 72 definer checks, managed release and revocation checks, 7 operator and scanner tests with mocked transport, 11 recovery tests and a cold restore with local rclone readback. Planned 15,000 tiny synthetic files locally. Separate local 15,000-document fixture took 26.98 seconds including setup, 443 ms publication and 1,021 ms for two searches. Check Actions on this documentation commit for final application results.

Next run the pilot with real Storage transport, isolated ClamAV, harmless synthetic test signatures and verified limits. Measure scan backlog against cleanup deadlines. Confirm independent backup destination, custody, retention, schedule and full recovery. Ordinary uploads still use browser checks. Search cues use explicit English wording on returned excerpts only. Denials remain visible and role order breaks coverage ties. No identity resolution, whole-record search or signed-in browser verification in this pass.

## 28 December 2026 (Sydney) — Encrypted recovery, bulk filing and firm evidence search

Application commit `862a0bd53b63bed0193f504cfd9e3309d6977d06`. Check GitHub Actions on the following documentation commit. Changed the archive utility and restore drill, Document Centre and filing queue, global workspace search, AI server functions, matter-index, database tests and CI. See [recovery](operations/BACKUP-AND-RESTORE.md) and [firm evidence search](MATTER-AI-HOSTED.md#firm-evidence-search).

Applied `20261228003930_firm_evidence_search.sql` on synthetic lxrairlqtdyfdoasuytw after local replay and a rolled-back hosted rehearsal. No separate hosted staging used. Verified timestamp, anonymous denial, authenticated grant, owner result, receipt and non-member rejection. Deployed JWT-verified v15 and compared all six files. No production backup, real client data or web publishing. Signed-in browser and live semantic ranking for the vague incident example remain unverified.

Passed 1,107 application tests, 11 offline verifier tests, lint, TypeScript, Deno, build, 126 migrations, 69 definer checks and encrypted cold restore with wrong-key, truncation, mismatched inventory, symlink, role and revision controls. An early parallel run exhausted local scratch space. Stopped the superseded fixture and repeated the checks separately. Local 15,000-document fixture took 27.3 seconds including setup, with 407 ms for publication and 978 ms for two searches together. One synthetic excerpt per file, no Storage calls. A separate test processed 15,000 mock file entries. Browser queue state still requires the tab to remain open.

Next agree region, backup destination, independent key custody and restore objectives. Add quarantine, persistent import manifests, real transfer benchmarks and labelled evidence retrieval tests including role reversal, denials, OCR and unavailable files. Keep synthetic-only until release controls pass.

## 27 December 2026 (Sydney) — Segmented processing and conversational case search

Application commit `ab18ecaae865d608ca54e9391ea9ec362526825f`. Check Actions on the following documentation commit. Updated matter-index extraction, batching and query handling, case-search, indexed search, grounding, search service, Matter AI interface, test fixtures and database regression suite. See [operations](MATTER-AI-HOSTED.md#conversational-case-search).

Applied `20261227125211_segmented_cases.sql` to synthetic lxrairlqtdyfdoasuytw after local replay. No separate staging used. Verified ledger, worker-only claims and private job restrictions. JWT-verified worker v14 matched all six files. Reindexed the synthetic 200-page Storage PDF. Worker v13 exhausted CPU on a 16-excerpt batch. After confirming the 503 we reset the failed lease and resumed at page 5 with v14 using four excerpts. Invoked the normal dispatcher between bursts without changing cron. Verified 200 ordered pages, 200 vectors, scans at 4, 22, 51 and 200, zero gaps and cleared segment. A separate hosted rollback test recovered physical pages 1, 4,000 and 8,000 plus vector and text hits from synthetic rows.

Passed 1,102 tests, TypeScript, Deno checks, lint, production build, PostgreSQL replay of 125 migrations and 68 definer checks. Local 8,000-page mixed PDF used 70 verified-file reads in 2,005 simulated leases. Provider responses in chat tests were mocked. No signed-in browser or full hosted 8,000-page Storage benchmark. Verify latency, provider citations and quota usage before expanding. Search is limited to 12 reviewed excerpts and physical page focus applies across accessible documents. Next add document selection, scan segmentation and coverage-tracked case reports. Keep hosted data synthetic pending residency approval.

## 27 December 2026 (Sydney) — Hosted case indexing and hybrid search

Application commit `e469d83b52be8baac4004f92f0252be13cbd380c`. Verify Actions on the documentation commit. Updated matter-index worker, PDF parser and batching, indexed search, source validation, coverage UI, SQL regression suite and large-fixture scripts. See [operations and scale checks](MATTER-AI-HOSTED.md).

Applied and verified migrations `20261227124005` and `20261227124213` on synthetic lxrairlqtdyfdoasuytw. No separate staging project used. JWT-verified worker v12 matches all six local files. Reindexed the synthetic five-page file with four scans via the hosted scheduler function. Ready with zero gaps. Local replay passed 124 migrations and 68 definer checks. Passed 1,097 tests, typecheck, lint, production build and Deno checks. Local Deno extracted 8,000 physical pages including four real scans. Hosted transaction rolled back after 8,000 synthetic rows verified cursor, coverage and final-page text and vector retrieval. The first approximate search missed the vector. The second migration fixed it and the hosted retest passed.

Still unverified end to end on an 8,000-page hosted upload, signed-in frontend and conversational synthesis. Current caps are 24 MiB, 64,000 excerpts and eight hits. Intelligence snapshots still read 12 files and 1,024 excerpts. Next reduce repeated Storage reads with segmented processing, measure CPU and quota use, verify signed-in coverage and build multi-pass cited answers. Keep real client data out pending residency approval.

## 27 December 2026 (Sydney) — Contract reasoning, evidence tasks and large PDF review

Application commit `20b00c9e809bfd7de291e80512e6c2ab60b1183b`. Check Actions on the following docs commit. [Workflow and constraints](MATTER-AI-HOSTED.md#contract-review-and-evidence-tasks). Added contract-map, evidence-task and bundle-reader components, worker, analysis and search modules. Updated intelligence, firm and search services, timeline, clauses, matter and task workspaces, database fixtures and regression tests.

Applied `20261227121719_evidence_tasks.sql` on lxrairlqtdyfdoasuytw after local replay. No separate staging available. Verified ledger, private table restrictions, anonymous denial and synthetic owner create/link read in a rolled-back hosted transaction. No persistent test task. Keep hosted data synthetic. Signed-in frontend deployment and provider calls unverified.

Passed 1,097 tests, lint, TypeScript, production build, database suite and scripts/matter-ai/check-bundle.mjs. Isolated Chromium review at 390px and production worker with synthetic PDF found blank page 2,777, matched pages 1, 4,000 and 8,000, and flagged receipt before dispatch. This tests local lexical search and rule-based chronology only. Hosted PDF indexing still caps at 8 MiB, 200 pages or 512 excerpts and intelligence reviews up to 12 files and 1,024 excerpts.

Next test signed-in restricted tasks after access changes and source replacement. Benchmark contract grouping and missed amendments with solicitor labels. Prioritise resumable hosted ingestion, gap accounting, per-page provenance, citation-checked retrieval and abstention for long case files.

## 27 December 2026 (Sydney) — Interactive evidence reconciliation and contract comparisons

Application commit `b29e41d8a861afcb97f1e435aafab276acda5b3b`. Verify Actions on the following documentation commit. See [workflow and limits](MATTER-AI-HOSTED.md#evidence-timeline-and-clause-comparison). Updated comparison, assessment, intelligence and search services, Matter AI components and tests. Added evidence-timeline and clause-review modules and shared the Drafting text comparison component. No migrations, Supabase changes or external provider calls. Existing hosted indexing, synthetic firm and access checks remain required.

1,089 tests passed in 179 files. TypeScript, lint and production build passed. Synthetic Chromium fixtures at 1280, 390 and 320 px checked account pairing, original-version actions, date inversion, filtering, payment clause redlines and question preparation. Version actions used fixture callbacks. No live signed-in, hosted download or model run. Verify restricted matters and refreshed access before wider use.

Next test against solicitor-labelled accounts, ambiguous object identifiers, repeated notices and prepayments. Extend the snapshot and link originals to exact pages and assigned verification tasks. Clause candidates use keyword rules on excerpt lines. Review the full agreement before relying on a comparison. Add defined terms and amendment chains before risk scoring. The indexed snapshot and retrieved search excerpts have different coverage. Neither represents every file in a matter.

## 27 December 2026 (Sydney) — Evidence-linked drafting and solicitor review

Application commit `cef1e101ea762a8236987f837476fd9a1806e568`. Check Actions on the following documentation commit. See [the review workflow](DRAFTING-EDITOR.md#review-a-working-copy). Changes cover drafting, draft-review, ribbon, tools, page layout, draft schema and server, evidence validation, gateway, diff dependency and tests. No SQL, Supabase or provider configuration changes. Deploy client and server together. Previous clients may reject the new optional source references in revision bodies.

Local suite passed 1,069 tests in 178 files. The focused 25 tests also included the later history restoration regression. Final TypeScript, lint and production build passed. Chromium component fixtures at 1350, 390 and 320 px checked previews, exact quote navigation and unchanged text. Simulated provider tests covered rejecting invented excerpts. No signed-in hosted or live model verification. No production clearance.

Next benchmark findings against solicitor-labelled matters and measure omissions. Verify access changes during review, stable claim lookup after graph pagination changes, paragraph-level attribution and confidentiality of Word exports. Current links apply to a whole draft and can be manually edited. Do not treat them as a tamper-proof audit trail. Reviews use a snapshot up to 5,000 characters. They can omit important risks. A quote match does not prove an AI conclusion.

## 27 December 2026 (Sydney) — Drafting home

Application commit `27d93c6780eb3c6319073a308cca9c4db6e6768a`. Check Actions on the following documentation commit. drafting.tsx, draft-starters.tsx and drafting.css now separate blank creation from returning to a matter, preview editable outlines and filter/sort the selected matter’s returned draft titles locally. drafting.test.tsx covers preview, matter selection and title search. No database, migration or hosted Supabase changes.

Local checks passed for 1,062 tests across 178 files, lint, TypeScript and production build. Rechecked 12 editor tests and Chromium component fixtures after focus refinements. Desktop and narrow layouts used synthetic data at 1350, 390 and 320 px. Next verify keyboard and touch navigation with a signed-in solicitor and a populated matter. Search covers the loaded matter list of draft titles only.

## 26 December 2026 (Sydney) — Editable A4 pages and Word interoperability

Application commit `180ba28d3e3fbf9b3a6540563805cca216637324`. Verify Actions for the documentation commit directly after it. No migration, Supabase configuration change or hosted application deployment this session. Existing draft revisions store page settings, tables, embedded JPEGs and manual breaks. Deploy client and server together. Older clients may reject these drafts.

See draft-pages.tsx, page-layout.ts, draft-ribbon.tsx, draft-tools.tsx, drafting.tsx and drafting.css for horizontal browser column flow, page controls, print and revision restore. drafts.ts validates the document. word-import.ts, word-export.ts and import-word.tsx handle limited DOCX conversion. See [editor limits](DRAFTING-EDITOR.md) and package locks for TipTap table and image extensions.

Local suite passed 1,059 tests in 178 files. After adding a layout-only save regression and refining cursor handling the focused editor suite passed all 10 tests. TypeScript, lint, default and Node builds passed. Synthetic Chromium component fixtures covered desktop and narrow screens, DOCX export and reopen with table, picture, manual break and running text. A 90-paragraph fixture matched print boundaries on four A4 pages. No signed-in or native Word verification. Next check real Word, long rows, mobile keyboard navigation, revision restore and browser-specific pagination. Preserve originals, check first-page and section-specific formatting manually and keep images small.

## 26 December 2026 (Sydney) — DOCX import, Word controls and verified drafting context

Application commit `2f375a47e7c0719fc855881f400e7374983f18ce`. Check Actions on the following documentation commit. Updated draft-ribbon, drafting, draft-tools, styles, schema, Word import/export, draft-evidence, drafts.server, gateway.server and local smoke script. See [Word integration research and feature coverage](DRAFTING-EDITOR.md). No schema changes, paid calls or public deployment. Private preview refreshed. Existing authenticated AI graph and version access checks remain in use.

Select a matter then Import Word. DOCX body conversion is lossy. Inspect omissions and numbering. Sources allows up to five live approved or corrected claims. Only references come from the browser. The server reloads authorised graph pages and checks the latest decisions before and after inference. A page shift may conservatively require reselecting facts. The editor checks again before applying. The preview shows evidence context, not verified support for every sentence.

Local checks passed for 1,058 tests in 178 files, TypeScript, lint and both builds. Chromium fixtures checked layout at 1350, 390 and 320 px, A4 print, DOCX export and reimport and all tabs at 1350 and 390. Separate simulated graph tests covered revocation and claim changes. Local Qwen passed synthetic letter, rewrite and supplied witness checks. Neither a hosted solicitor session nor native Microsoft Word was exercised. No Microsoft integration is installed. Next test signed-in with real synthetic reviewed claims, persist supporting source references, evaluate document fidelity with legal fixtures and prototype a Word task pane in a development tenant.

## 26 December 2026 (Sydney) — Drafting redesign and Word export

Application commit `4bf2e5175c5aeb67ac2a7c51be9d82cfef1959e1`. Check the following documentation commit in Actions. No database changes or paid services. The Drafting route, workspace and starter gallery now support template-first and matter-first workflows. DraftCanvas provides a formatting ribbon, zoom, heading navigation, read-only evidence review and the existing assistant. Extended the saved document schema and added lazy DOCX export. See [editor decision](DRAFTING-EDITOR.md).

Local checks passed for 1,043 tests, TypeScript, production and Node builds. After splitting the starter definitions to clear two lint warnings, 17 focused tests passed and lint was clean. Chromium component fixtures at 1350, 390 and 320 px covered template selection, distinct matter rows and editor layout. A downloaded letter reopened in python-docx. Print produced one A4 page without app controls. Fixtures used synthetic records and mocked navigation. No signed-in browser run, commercial provider call or Microsoft Word fidelity test. Private preview refreshed. No public release.

Next test real authenticated transitions and multi-page print, benchmark Word import and round-trip fidelity, then add opt-in verified sources with version checks to drafting prompts. The current Sources tab displays evidence but never automatically submits it. Avoid inferring court compliance from starter text.

## 26 December 2026 (Sydney) — Drafting workspace and contextual editing

Application commit `e338f2e81a1752fa9a76d8e82d7b4c296dbc362c`. See Actions for the following documentation commit. The authenticated /drafting route is linked from the sidebar, matter workspace and Document Centre. TipTap supports headings, inline formatting and undo/redo. drafts.functions, drafts.server, schema validators and the AI gateway support shared working copies, autosave, revision restore, conflicting-save recovery and reviewable generation or single-paragraph rewrites. See [configuration and limits](MATTER-AI-HOSTED.md#drafting-workspace).

Applied `supabase/migrations/20261226083331_drafting.sql` to synthetic Tokyo after local replay. Verified exact ledger, RLS, anonymous denial, no direct member reads and a rolled-back authenticated owner flow saving and reading two versions. No hosted staging project. Local checks passed for 1,038 tests across 175 files, TypeScript, lint, production build, 121 migrations and 66 security definer signatures. Database tests include restricted matters, cross-firm access, retries and competing versions.

Updated the private chat worker and added check-drafting.ts. The initial local Qwen result invented a purchase and changed a request into an acknowledgement. Revised instructions and checks passed twice on the synthetic receipt letter and deadline-preserving rewrite. The existing conversation smoke check passed too. These fixtures cannot establish legal accuracy. No commercial calls, signed-in browser test or public deployment. Next verify signed-in desktop and mobile, add explicit verified-fact selection, DOCX export and controlled filing to Documents. Working copies are not filed evidence.

## 26 December 2026 (Sydney) — Evidence graph and solicitor review

Application commit `6aa289e57b46e6c94b328e53bcc54e30cc26112e`. Check Actions on the following documentation commit. MatterSearch now mounts EvidenceGraph. The graph schemas, server functions and authenticated RPCs support paginated source-specific links, explicit review confirmation, correction history and superseded evidence. The solicitor role alone can decide. Owner access is read-only. Replaced evidence needs a fresh decision. See [scope and retention](MATTER-AI-HOSTED.md#evidence-graph-and-solicitor-review).

Applied `supabase/migrations/20261226080545_evidence_graph.sql` in synthetic Tokyo after isolated replay. Verified matching ledger, no anonymous RPC access and no direct member decision insert. No hosted staging project. A rolled-back publication returned two links under authenticated owner claims with review disabled. Verified no fixture rows remained. Existing hosted files contain no eligible links and the firm has only an owner. No hosted solicitor write or signed-in browser pass. No public release.

Local checks passed including 1,026 tests across 173 files, TypeScript, lint, production build, replay of 120 migrations and 64 public security definer checks. ai-index.sql covers role denial, solicitor decisions, blank corrections, stale revisions, ethical walls, source replacement and retained history. EvidenceGraph tests cover permissions, filtering, version downloads, pagination, correction and failed saves.

Next verify signed-in desktop and mobile with synthetic solicitor access and labelled evidence. Add version comparisons and explicit identity linking. Decisions do not yet govern automatic answers or briefs. The roadmap proposes a dedicated matter Drafting tab.

## 26 December 2026 (Sydney) — Stored evidence claims and numeric citation checks

Application commit `72f301f05c861343cdc73484368ca4e4190f85c9`. Check Actions on the following documentation commit. The gateway and grounding validator now require numeric tokens in strict findings to appear in the cited quote and reject numbers clipped at quote boundaries. The intelligence server checks source lines, relationship direction and mixed index generations. MatterIntelligence lists relationships using the existing source download and filter controls.

Applied `supabase/migrations/20261226073113_persistent_intelligence.sql` to the synthetic Tokyo project after local replay. No separate hosted staging project. Verified matching ledger version, generated claims arrays on 248 existing excerpts, zero OCR claims, no authenticated direct read and no anonymous snapshot access. A rolled-back authenticated owner snapshot returned 246 excerpts and one inserted test relationship. Verified no test row remained. See [extraction limits](MATTER-AI-HOSTED.md#persistent-evidence-claims).

Checks passed for 119 migrations including replacement, OCR, version changes and access control in ai-index.sql, 1,022 tests including 149 focused AI and UI tests, lint, TypeScript and production build. Offline benchmark returned 10/10 top-three retrieval, 8/8 valid quotes and 24/24 invalid examples rejected. No paid calls, new signed-in browser test or public deployment.

Next implement reviewer decisions with revision history independent of replaceable excerpts. Present claims are unverified, limited to supported labelled fields and explicit relationships. Refresh open snapshots after re-indexing. Continue with solicitor-labelled reliability tests and expanded review coverage.

## 26 December 2026 (Sydney) — AI engine and indexed matter review

Application commit `0e2e8e8b05205b2865373d7d154093202be28e70`. Check Actions on the following documentation commit. Synthetic only. No public deployment or paid processing.

Applied `supabase/migrations/20261226071053_matter_intelligence.sql` to Tokyo and verified ledger version 20261226071053. A rolled-back authenticated owner check returned four files, 246 excerpts including eight OCR excerpts, no vectors and no anonymous execute grant. Local database replay and access tests covered document versions, ethical walls and a 200-page fixture.

MatterSearch now mounts MatterIntelligence. The snapshot RPC and intelligence.server read current authorised evidence on demand. Review timelines, matching and disputed accounts, people, labelled facts and checks. Refresh after changes. There is no durable fact approval history yet. See [provider settings and limits](MATTER-AI-HOSTED.md#indexed-matter-review-and-structured-findings). The gateway and grounding validator check source IDs and literal quotes in strict mode. Commercial paths were mocked. No signed-in browser pass for this new panel.

Local checks passed including 1,013 tests, lint, type checking after correcting two test index accesses, production build and database suite. The offline evaluate script found the expected document in the top three for 10/10 questions and accepted 8 valid quotes while rejecting 24 invalid examples. These are fixture checks only. Local Qwen with fixture transport got the interview location and follow-up date right but initially inferred a false conflict from a custody log. After revising assessmentPrompt the rerun reported agreement and the 125 AI tests and build passed again. Preserve this as a reasoning regression case and expand with solicitor-reviewed examples. Next follow the [roadmap](DEVELOPMENT-ROADMAP.md#matter-ai-delivery-order).

## 24 December 2026 (Sydney) — Signed-in sidebar, invoice corrections and identity review

Application commit `a9118f0d693939b467d4af7c70f69f8a5dc41aa5`. See the following documentation commit for CI. Verified the existing signed-in single-firm workspace in Chrome on the sidebar build at 1197px and in a 390px mobile frame. Firm label visible with no dropdown or horizontal sidebar overflow. Opened and closed the mobile drawer. No physical handset or signed-in multi-firm account tested. Private release15 serves the sidebar build without a chat worker.

Updated comparison, assessment, search.server, MatterSearch and tests. Explicit corrections with repeated references retain competing amounts and dates. Partial names and compatible initials at the same event and date trigger linked identity review. The unresolved short form stays out of comparisons and chronology. Both unresolved identity and competing values block generation. See MATTER-AI-HOSTED.md for limits.

Passed 1,000 tests across 171 files, lint, TypeScript, Node production build and isolated PostgreSQL replay of 117 migrations. Read-only hosted ledger unchanged at 20261223225840. No hosted migration or public deployment. Next test incomplete corrections, same-name individuals, signed-in evidence export and approved model grounding.

## 24 December 2026 (Sydney) — Sidebar firm identity

Application commit `bc6d8baa8c816f96b61de18cf9dfc775a1b2af18`. Workspace uses SidebarFirm and styles.css to show the sole firm name as text, a static empty state for no memberships and the existing switcher for multiple firms. Expanded tablet navigation retains the firm area. FirmProvider, roles, settings and database access remain unchanged.

Local checks passed 985 tests including eight firm context tests, TypeScript, lint, production build and isolated replay of 117 migrations. Headless Chromium checked rendered component fixtures with production CSS at nine widths from 320 to 1280 pixels, all three membership counts and collapsed visibility. No signed-in browser session or public deployment. See the following documentation commit for CI. Next verify in the full signed-in navigation and continue the evidence review tasks below.

## 24 December 2026 (Sydney) — Nearby qualifications in attendance and invoice records

Application commit `55295f54189ef69f673b4d6245a966f92383cb57`. See the following documentation commit for final CI. Extended the existing checks in comparison.ts and added 19 cases in assessment.test.ts. Common qualifying words no longer become part of a person's name. Immediate uncertainty markers and subject-specific follow-up statements can exclude matching attendance, totals or dates from derived claims while keeping raw evidence visible.

Local verification passed 112 focused checks, 980 full-suite tests, lint, TypeScript, Node production build and isolated PostgreSQL replay of 117 migrations. Read-only hosted ledger check confirmed 20261223225840. No deployment or schema change. This is a rule-based filter for retrieved excerpts. Pronoun references, uncommon wording and split context still need human review.

Next evaluate explicit invoice corrections, ambiguous identities and authenticated browser exports. See MATTER-AI-HOSTED.md.

## 24 December 2026 (Sydney) — Attendance and invoice evidence qualification

Application commits `9c1d45f`, `64efcaa` and `8be3ab9` on main. Extended the shared direct-statement filter to attendance, invoice totals and invoice due/issue dates. Adjusted its boundary handling so an otherwise direct attendance statement after preceding narrative text remains eligible. Unqualified denials are preserved; questions, quoted claims and trailing qualifications are excluded from derived comparisons.

Added regression coverage for attendance questions and direct denials, uncertain/trailing qualifications, exact source IDs, multi-sentence records, invoice amount language, invoice due dates and conflicting direct figures. Original source excerpts remain in the retrieved evidence; the filter only governs derived comparisons and chronology.

GitHub Actions run [51568384513](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/51568384513) passed on `8be3ab9`: 961 tests across 171 files, lint, Node production build, TypeScript and isolated PostgreSQL/RLS replay (117 migrations). No Supabase schema, hosted configuration, live data or deployment changes. This is deterministic extraction, not a finding of factual truth; natural-language edge cases and browser/model evaluation remain open.

Next: evaluate paraphrase, negation, ambiguous identities and groundedness against reviewed synthetic matter records; verify authenticated browser evidence export; then settle retention, audit and deletion controls before expanding saved AI use.

---

## 24 December 2026 (Sydney) — Uncertain interview dates and event times

Application commit `15a051afc2832c2aa48bfbab14884c8ac268b0b1`. See the next documentation commit for CI. comparison.ts applies a shared standalone statement check to numbered interview dates, event times and venues. assessment.test.ts adds 16 regressions covering uncertainty, false support, apparent inversions, direct disagreements, distinct interview numbers, quote preservation and raw evidence.

Local verification passed 959 tests, TypeScript, lint, the Node production build and an isolated PostgreSQL replay of 117 migrations. Hosted ledger checked read-only at 20261223225840. No schema change or deployment. The filter governs derived claims only. It may skip genuine embedded statements and cannot see qualifications outside an excerpt. Browser and model evaluation remain separate.

Next test attendance questions, trailing qualifications and invoice language. Preserve direct denials and source IDs. See MATTER-AI-HOSTED.md for review limits.

## 24 December 2026 (Sydney) — Venue attribution

Application commit `c7affa22f1798c925a19d2e1be61d3970a3bc316`. In comparison.ts, restrict venue matching to direct declarations and exclude common uncertainty markers. In assessment.test.ts, reproduced the false conflict then verified the fix and direct attendance denial. Focused suite passed 75 tests. Full suite passed 943 tests. Lint, TypeScript and Node build passed. See the following documentation commit for exact GitHub checks.

This conservative rule can miss embedded statements. Excerpt boundaries can still obscure context. Next test uncertain numbered interview dates and event times. Preserve explicit conflicting dates. No migration, hosted configuration or public deployment change.

## 24 December 2026 (Sydney) — Evidence reconciliation and case assessments

Application commit `43a1970f1caf20151701eee3f735df89d86afc7d`. Check the following documentation commit for final CI. Updated MatterSearch, search functions, comparison, assessment, tests and the local model smoke test. See MATTER-AI-HOSTED.md for workflow and limits.

- Explicit named venues, attendance, numbered interview dates, duplicate excerpts, cited single-account checks and conflict-aware plain-text evidence briefings. Assessments require two distinct cited documents and reviewed current sources. Scope remains up to eight excerpts. Rules cannot determine independence or factual truth.
- Local suite passed 940 tests before the additional download test. Focused suite passed 73 tests including download, then UI and types passed after a test-only override fix. Lint, Node production build and 117-migration isolated PostgreSQL replay passed. Real local Qwen with synthetic Supabase responses cited S1 and S2, added rule-based verification and blocked assessment for conflicting venues.
- Private release14 auth route returned 200. Hosted ledger remains 20261223225840. Read-only check found one synthetic matter with multiple active versioned documents. No schema or edge changes, public deployment or live external provider calls. Next verify authenticated browser export and evaluate paraphrase, negation, ambiguous names and groundedness with reviewed synthetic matters.

## 24 December 2026 (Sydney) — Saved Matter AI and briefings

Application commit `fb4e0d4638898d5b527f22fc66a03d54993d4cf1`. See the following documentation commit for final CI. MatterSearch, search.functions, memory.server, brief, check-chat and SQL and UI tests now cover private turns, three-question server context, review and automatic record summaries with plain-text download. See MATTER-AI-HOSTED.md for limits.

- Applied migration `20261223225840_matter_ai_turns.sql` to the synthetic Tokyo project after isolated local replay. No separate hosted staging project. Verified matching ledger and policy, then insert, update, read and delete using authenticated role and synthetic owner claims in a rolled-back SQL transaction. No real credentials or live sign-in involved.
- 117 migrations and PostgreSQL tests passed. Local full suite passed 932 tests before adding a context disclosure test. Final focused suite passed 16 tests, lint, types and Node build passed. Real loopback Qwen with simulated Supabase transport saved and restored two correctly cited turns. Private release13 auth route returned 200. No public deployment.
- Next verify signed-in browser reload and download, approve retention, audit and deletion controls and evaluate reviewed evidence summaries. Current report is computed on demand from records. No external provider test or production readiness claim.

## 24 December 2026 (Sydney) — Conversational Matter AI

Application commit `c9e18ca2fed80a8f538b71565c28f6202cd8bd7a`. Server-selected gateways, session-only follow-ups, evidence review and citation checks. See MATTER-AI-HOSTED.md for setup. Private Node release12 uses a temporary loopback worker. No hosted migration, Edge Function change or public release.

- Local verification passed 926 tests, lint, TypeScript, production build and database checks with 116 migrations. Private auth route returned 200. Unauthenticated worker access returned 403.
- Real local Qwen with synthetic retrieval fixtures answered Parramatta and 12 May 2026 with S1 across two turns. External provider tests used mocks. Next verify signed-in browser turns and approved hosted inference with synthetic data before extending retention. No real client data.

## 24 December 2026 (Sydney) — Quick Add and hosted verification

Application commit `f8e7e74b4dd1c5c0922585d73ab9f81ac4a168ff` on main. Check the immediately following documentation commit for the GitHub Actions result.

- Quick Add now uses a Radix portal outside the blurred toolbar, a desktop action grid, a compact selector and separately scrolling fields. Updated quick-add.css, upload counts, dashboard wording and matter upload guidance. Split shared contexts, hooks and UI variants into dedicated modules. Added rendered dialog and role tests.
- Authenticated Chrome verified all ten modes at 320, 390, 410 and 1212 CSS pixels. Checked short 360×440 and landscape 740×320 frames. Fixed the tablet toolbar going 41 pixels beyond its available width. Saved and completed one synthetic task after switching modes. Tested client search, additional matter confirmation, filters, dashboard next actions (three, matched SQL), mobile document details and overdue CSV download. The partial-payment queue had no hosted rows.
- Synthetic Supabase verified 200 pages and vectors, four scans, final-page retrieval and a matching citation download. See MATTER-AI-HOSTED.md. No migration or worker change. Temporary faster test dispatch removed. Private Node release10 uses the existing synthetic firm and hosted index flags.
- Local results include 917 passing tests, 116 migrations replayed in PostgreSQL, production build and TypeScript successful, zero ESLint warnings or errors. Next check physical iOS and Android keyboards, larger firm datasets and throughput at the ordinary schedule. Keep Tokyo synthetic-only.

## 24 December 2026 (Sydney) — Review fixes

Application commit `af731b6fd0371b1b4beab4033b5af44cfe4573c1` on main. The following documentation commit is the CI target for this push.

- Billing workspace and invoice-state now gate exports on all payment pages and show overdue partial payments in both queues. CRM, client profile, task, communications and matter workspaces open search results by ID. Quick Add and matter creation use paged client lookups and per-client matter review.
- Hosted migration `20261223110753_enquiry_conversion_clearance.sql` applied and ledger matched. New conversions and links require clear conflict status. Existing records remain untouched. Verified blocked and cleared transitions in a hosted rollback. The local conversion suite covers four uncleared statuses, rollback and concurrent retry. No separate hosted staging project was available.
- Workspace and overview share the timezone-specific dashboard cache. Firm functions count matters without pending tasks with a filtered join and search client names without the first-50 cutoff. Document bulk edits share the filing rules in bulk-filing.ts. app.css imports the original base, register and mobile styles in order.
- Hosted matter-index v11 active with JWT verification and matching source. Verified hosted five-page OCR re-index and 200-page local synthetic processing. See MATTER-AI-HOSTED.md for scope.
- Local checks passed for 916 Vitest tests, 11 recovery tests, 116-migration isolated PostgreSQL replay, Deno type checking, TypeScript, Node build and lint (11 existing warnings). The built auth route and bundled register, billing and mobile CSS passed a smoke check. Verify GitHub Actions for the exact documentation head.
- Next verify signed-in large directory search, dashboard totals, mobile layouts and CSV downloads in a browser and measure hosted paired-page throughput. Continue replacing source-string checks with interaction tests. Keep Tokyo synthetic-only pending residency review.

## 24 December 2026 (Sydney) — Mobile intake and full PDF cursor range

Application commit `ee0278030a0e83e61529cda545f10708feab6faf` on main follows bd27c03 (CI 51305425912 passed). Check the documentation head for this push's CI.

- Workspace, QuickAdd, CRM, ClientProfile, matter directory and styles now provide a phone drawer with focus return, compact filters, conflict status at conversion, direct matter navigation and labelled mobile rows. Private Cloud port 3000 serves release7.
- Shared Chrome frames tested at 320, 390 and 410 CSS pixels. The 320-pixel Document Centre went from 361 to 305 pixels of content in a 305-pixel usable viewport. Verified the PDF drawer, navigation, Escape, filters and linked workspace. Actual devices and screen readers still need review.
- Hosted synthetic enquiry Synthetic Intake QA 2317 progressed through Initial review to Accepted with an active client and new matter. Checked the links in Supabase and reopened the workspace from both the board and profile. Conflict status remained not started. Conversion does not establish conflict clearance. The synthetic records remain available for regression testing.
- Added scripts/matter-ai/large-fixture.py, check-large-pdf.ts and extended tests/database/ai-index.sql. Real local 200-page OCR/extraction and separate hosted rollback passed. See MATTER-AI-HOSTED.md for boundaries and next checks. No migrations or worker changes.
- 907 tests passed, Node build, TypeScript, Deno check, 115-migration disposable database suite and lint passed with 11 existing warnings. Continue with real-device checks, hosted throughput and residency review before handling client data.

## 23 December 2026 (Sydney) — Practice workspace and hosted scan verification

Application commit `73695e64bd02295b078b88a89240c9708fa2e167` on `work/matter-document-search`. Previous head 842b094 passed run 51179339350. Check the documentation head for final CI.

- Updated documents-workspace, firm-overview, crm-workspace, client-matter-workspace, matter-directory-workspace, matter-search, billing-workspace, firm-settings, workspace and styles.css. Added register-views and tests. Board counts and CSV now use the selected pipeline and visible stages. Closed matters can be selected directly.
- Verified 907 Vitest tests across 165 files, TypeScript, Node production build and lint with 11 warnings, zero errors. Private port 3000 serves release5. Signed-in desktop checks included file search and reset, folders, PDF preview, Today jumps, pipeline presentation, direct client navigation, empty-stage recovery, billing tabs, calendar, tasks, communications and settings. No destructive workflows exercised.
- Same hosted synthetic Supabase project and worker v10. No new migrations, membership changes or model generation. The five-page upload remains filed for regression checks. See MATTER-AI-HOSTED.md for the successful browser-to-OCR-to-citation run.
- Follow up with phone and keyboard usability testing, multi-pipeline practitioner review, full-size OCR throughput and the existing regional and security checks before handling real data. No changes to main or other contributors’ branches.

## 23 December 2026 (Sydney) — Resumable PDFs and authenticated frontend

Application commit `f07c7afb631373697aeede26f9acb86fb2fe9738` on `work/matter-document-search` follows 0a40a9f (CI 51175012131 passed). See the final push for the documentation commit and CI.

- Applied 20261222214621_matter_ai_pdf_resume.sql to the synthetic Tokyo project. All 115 migrations replayed locally. Verified 61 definer signatures, denied browser worker grants and denied anonymous search. The public JSON signatures are unchanged.
- Deployed JWT-verified worker v10. All six files matched. Verified a 60-page file locally with four actual scans and hosted cursor progress separately in a rollback test. See [operations](MATTER-AI-HOSTED.md) for limits.
- Updated the PDF reader, worker, batch logic, citation validation, comparison engine, generation checks, MatterSearch and regression tests. Reconciliation links repeated accounts and flags date or time inversions.
- Private Node build deployed on Cloud port 3000 with restart on wake. The launcher needs the Cloud network proxy for Supabase. After correcting that setting the existing signed-in session loaded, searched and downloaded the cited revision. No public Lovable release or model generation. Local suite passed 905 tests across 164 files, Node production build, TypeScript, Deno check and lint with 11 warnings.
- Next verify a large PDF from browser upload to final publication, reduce repeated downloads, assess chronology across wider synthetic matters and review regional processing requirements.

## 23 December 2026 (Sydney) — Hosted mixed PDF processing and document classification

Application commit `d19b61d8668aa3da1da1a44896093efd4016b4fb` follows 57d78f0 on `work/matter-document-search` (previous CI 51168817777 passed). Check the latest documentation commit for final CI.

- Applied 20261222212400_matter_ai_ocr.sql and 20261222212845_matter_ai_classification.sql to the synthetic Tokyo project. All 114 migrations replayed locally with 61 definer signatures. Grants still deny direct authenticated chunk reads and completion, and anonymous matching. The existing JSON RPC signatures are unchanged.
- Deployed JWT-verified worker v9. Confirmed all six files match. Temporary v8 verified private Storage, real digital extraction, scanned-page OCR and embedding. The test object was removed. Verified authenticated database retrieval separately in rollback. Four normal jobs ready with 43 excerpts. No PDF remains from the smoke test.
- Changed matter-index, private derived columns and RPCs, server retrieval and generation checks, source contracts, evidence analysis, MatterSearch, Deno smoke and regression tests. See [hosted operations](MATTER-AI-HOSTED.md) for verification and constraints.
- Deno checks and a real two-page local OCR smoke passed. The web interface remains on the development branch. No public release or live client use.
- Next verify signed-in upload, retrieval and download, benchmark OCR resource limits and error rates, evaluate classification across a wider corpus and review asset hosting and Australian data processing before real client use.

## 23 December 2026 (Sydney) — Hosted page citations and review checks

Application commit `2f61f559f2c199d71515a94f4101daaf4ca08100` on `work/matter-document-search` follows 0088043 (CI 51166524655 passed). Check CI on the documentation commit for the final suite.

- Applied 20261222205851_matter_ai_pages.sql to synthetic project lxrairlqtdyfdoasuytw. The ledger contains 112 entries. Added private.ai_chunks.page_number and updated the JSON inside ai_finish and ai_match. Public signatures and access grants are unchanged. No public types changed.
- Deployed JWT-verified matter-index v6. All five files match source. Refreshed the synthetic attendance record and verified 43 passages across four ready records. An authenticated rollback probe retrieved page 3 and left no document. Anonymous match and authenticated completion remain denied.
- Updated the hosted adapter, search function, MatterSearch, local E2E script and database and application tests. Generation checks the reviewed evidence digest. Changing matters clears results. See [operations](MATTER-AI-HOSTED.md).
- Verified 112 isolated migrations, 61 definer signatures, Deno check and simulated PDF processing. The local AI stack and signed-in hosted web flow were not run in this pass.
- Next test an uploaded digital PDF through hosted Storage, verify signed-in branch search and generation, evaluate isolated OCR and add document classification. No frontend publication or client data.

## 23 December 2026 (Sydney) — Digital PDF worker and recorded chronology

Application commit `660563e5e2973c79a6385ab1155d6f4b2f8524df` on `work/matter-document-search` follows 753da47 (CI 51147721594 passed). See [hosted operations](MATTER-AI-HOSTED.md) for limits and the remaining Storage check.

- Shared the existing server PDF reader with supabase/functions/matter-index. Worker v5 is active with JWT verification. All five deployed files match. No schema changes. The scheduler refreshed the synthetic attendance description in one attempt and all 39 passages were ready. No current PDF was available in the hosted database.
- Extended comparison.ts, search.server.ts and MatterSearch with a cited chronology of explicit event starts and invoice deadlines from retrieved evidence. It does not modify the matter chronology. The web branch remains unpublished.
- Local checks passed 888 tests across 163 files before adding the final UI test, then all four MatterSearch tests. Production build, TypeScript, lint (11 warnings), Deno check and a Deno worker smoke test with simulated Storage, RPCs and embeddings passed. A mismatched digest produced no chunks.
- Next verify a synthetic PDF through hosted Storage, test authenticated web retrieval on an approved deployment, evaluate OCR isolation and measure queue throughput. Keep real client data out.

## 23 December 2026 (Sydney) — Hosted indexing and source comparison

Application commit `23f197f01ba2f2f7bb3fec2d06ef24e1282b1369` on `work/matter-document-search` follows de47299 (CI 51017284331 passed). The branch head includes the [hosted operations guide](MATTER-AI-HOSTED.md). Check the push run for the exact branch head.

- Deployed JWT-verified Supabase Edge Function matter-index v4, enabled pgvector, pg_net and pg_cron, and enrolled the existing synthetic firm. Migrations 20261222120100, 20261222120200 and 20261222120300 applied to lxrairlqtdyfdoasuytw with runner versions aligned to repository filenames. Verified 111 versions with zero drift. Regenerated Supabase types.
- Files include supabase/functions/matter-index, the three forward migrations, database access tests and signature inventory, the shared extractor, hosted query adapter, comparison engine, MatterSearch UI and tests. The existing Document Centre owns originals and version downloads.
- With permission, linked one unfiled DOCX to its same-client matter. Hosted processing verified the stored bytes and indexed 37 passages. Two synthetic descriptions in a separate verification matter are ready. A third probe was archived. Verified semantic matching, edit invalidation, re-indexing, cross-firm denial and citation version identity. Last five observed cron runs passed with zero failed jobs. Twelve embeddings per request hit a CPU limit. Two per request succeeded.
- Local verification passed 885 tests across 162 files, lint with 11 warnings, TypeScript, production build, Deno type checking, clean PostgreSQL migration replay, 61 definer signatures and cold restore. The web branch has not been deployed. Hosted browser authentication through the query function remains unverified.
- Next verify signed-in hosted web search and download, evaluate false matches with broader synthetic matters, add isolated hosted PDF/OCR processing, improve throughput and review Australian processing requirements. Keep real client data out.

## Earlier on 22 December 2026 — Local Matter AI verification and hosted alignment

Application commit `dac01976a4b467ca1501a1d24959dc9c83274001` on `work/matter-document-search` builds on 0d126f2. The original integration note below is historical. The preceding CI run 51004036416 passed. Check the latest push run for the documentation commit.

- Verified the existing Document Centre and Matter AI path against real local Auth, PostgreSQL, PostgREST and Storage. Docker layer capacity required running services natively. The [local guide](MATTER-AI-LOCAL.md) records setup, coverage and operational limits.
- Updated vite.config.ts, .gitignore, regenerated Supabase types, MatterSearch, AI extraction, local adapter, search and regression tests. Added scripts/matter-ai worker, model checksums, dependencies, setup and synthetic end-to-end test.
- Applied ten previously pending migrations from 20261221133000 to 20261221220000 and 20261222120000 to the owner-confirmed synthetic Tokyo project. Aligned each newly assigned runner timestamp with its published repository version immediately after application. No existing migration files changed. Verified 108 versions with no drift, RLS, grants, appearance trigger and a rollback-only authorised receipt and invalid version rejection. Hosted model processing remains off.
- Local results were 878 tests across 161 files, TypeScript and production build passed, lint zero errors and 11 warnings. The isolated acceptance script passed, including a changed answer on version replacement and access revocation. Chromium reached the local cited answer after sign-in. External fonts were blocked in the smoke test. No hosted app or external model verification.
- Next isolate parsers and queue ingestion, add durable index lifecycle and immediate deletion, evaluate conflicting and unanswerable questions, then review hosting and provider controls before any client use.

## Earlier on 22 December 2026 — Matter AI synthetic integration

Implementation commit `3bd4d55` on `work/matter-document-search` extends draft #92 at f56aa54 from main a271320. Both existing drafts are untouched. See the [operating steps](LEGALOS-INTELLIGENCE-ARCHITECTURE.md#9-working-path-for-a-synthetic-test-firm). Check the LegalOS checks run for the branch head for hosted CI results.

- Changed client-matter-workspace, MatterSearch and its tests, src/lib/legalos/ai orchestration, parsers, adapter, server function and tests. Added fflate, saxes and unpdf in package.json and bun.lock. Updated database verification, definer inventory, roadmap and architecture.
- Migration 20261222120000_matter_ai_access.sql adds matter_ai_access and record_matter_ai_access. Applied only in disposable local PostgreSQL. Connected project lxrairlqtdyfdoasuytw in ap-northeast-1 reported 97 versions through 20261220001543. Ten main migrations from 20261221133000 through 20261221220000 are also absent. No live-only versions. Reconcile before rollout. Live document bucket private, RLS enabled on matters, memberships, documents and versions.
- Local checks passed with 876 tests in 161 files, TypeScript, production build and lint (11 warnings, zero errors). PostgreSQL replay passed 108 migrations and 57 definer signatures including access tests. Cold restore drill passed. Synthetic component and HTTP fixture tests do not establish hosted authentication, model availability or lawyer usability.
- Next verify in an isolated synthetic project, regenerate types, test authenticated downloads and gateway compatibility, evaluate extraction and retrieval on a larger corpus and complete the privacy review. Do not use client files.

**Last updated:** 22 December 2026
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

## 5. Live Supabase snapshot — verified 19 December 2026

- Project ref: `lxrairlqtdyfdoasuytw`.
- Status: `ACTIVE_HEALTHY`.
- PostgreSQL: 17.12.
- Reported region: `ap-northeast-1`.
- Organisation plan: Free (latest known).
- Live migration versions: 94.
- Repository migration files: 94.
- Version lists: identical, verified by comparing all version prefixes against the live migration ledger.

Latest applied version `20261219142018` requires upload extensions. Version `20261219141614` adds a register export. Version `20261219135957` serializes calendar feed replacement and revocation. Section 21 covers the register and calendar changes. The earlier numbered sessions below document their own historical checkpoints.

The exact migration history is in `supabase/migrations/`; do not rename or modify deployed migrations. Add forward-only migrations.

### Important live limitations
- `ap-northeast-1` is not an Australian region. Do not claim Australian data residency. Resolve the region and contractual data-processing requirements before using real client data.
- Leaked-password protection is disabled and unavailable on the current Free plan. Do not state that it is enabled.
- The 19 December catalog check found 47 public-schema SECURITY DEFINER signatures, including three anonymous endpoints. See tests/database/definers.json for their effective API grants. The endpoints require continued function-by-function review; do not blanket-revoke grants.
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
- Successful baseline run: [run 50281434162](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50281434162), commit `9449096bca402822d5a813485b7b916d5b5d483c`; the tests, TypeScript check and production build passed.
- The CI workflow now also runs `bun run lint`, matching the repository's required verification checklist.
- Application and workflow changes are committed through `81fe1e1f85145e574abbdfae20f54346966aae3c`. Its run [50284079492](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50284079492) was pending when this handover was prepared. The later handover commit will trigger another run; verify the exact final commit before declaring CI green.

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
- Current application/documentation branch head before this handover refresh: `81fe1e1f85145e574abbdfae20f54346966aae3c`.
- CI for that commit: [run 50284079492](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50284079492), pending at the time of this update. Verify the run triggered by the final handover commit before declaring CI green.


## 11. Continuation session — 18 December 2026

### Repository inspection and work completed

- Re-read the mandatory continuation playbook, shared agent rules, operational handover, product blueprint, roadmap and architecture. Inspected the current source tree, Quick Add component/tests, document uploader, document server functions, storage implementation notes, CI workflow and recent Git history.
- Found that Quick Add's camera-scan workflow was uploading directly to Supabase Storage. Unlike the Document Centre's normal upload path, it bypassed the shared file-signature validation, SHA-256 fingerprint calculation and resumable TUS uploader, and it did not record the version checksum.
- Updated `src/components/legalos/quick-add.tsx` so scans use `uploadLegalDocument`, record the checksum through `recordFirmDocumentVersionChecksum`, and only then finalise the immutable version. Upload failures continue to use the existing failed-version and cleanup workflow.
- Added a regression test in `src/components/legalos/quick-add.test.ts` asserting that scan upload, checksum recording and finalisation occur in the correct order and that the direct Storage upload path is not used.
- Updated `DOCUMENT-STORAGE-IMPLEMENTATION.md` to record that Quick Add scans share the Document Centre's validated/checksummed/resumable upload pipeline.
- Updated `.github/workflows/ci.yml` to run `bun run lint` in addition to tests, production build and TypeScript checking.
- These changes were committed directly to `main`; the application/workflow commit before this handover refresh is `81fe1e1f85145e574abbdfae20f54346966aae3c`.

### Live Supabase review

- Reconfirmed the connected project is `ACTIVE_HEALTHY` on PostgreSQL 17.12, reported region `ap-northeast-1`.
- No schema, migration, Auth, Storage or live data changes were made in this session.
- A read-only catalogue screen found 36 exposed SECURITY DEFINER functions: three callable by `anon` and 33 callable by `authenticated`. All 33 authenticated-callable functions had either a direct `auth.uid()` check or an identity/firm/role/matter/document access helper referenced in their definitions; none fell into the no-identity/no-access-helper screen. This is a coarse screening result, not proof that every function is correctly authorised.
- All 36 screened functions had a pinned `search_path`. The three intentionally public functions were individually inspected: calendar feeds require a token whose hash matches an active member's unrevoked feed and apply matter restrictions; public firm intake details are returned only for firms with intake enabled; public enquiry submission validates input and firm enablement and applies a honeypot, per-firm rate limit and duplicate suppression.
- Do not blanket-revoke the authenticated function grants. Continue the planned function-by-function review and adversarial testing.
- Existing limitations remain: non-Australian reported region, leaked-password protection disabled on the current Free plan, and no separate staging environment. No real-client-data readiness claim is made.

### Verification status and next priorities

- The original Quick Add scan regression test passed in run [50285075151](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50285075151) for commit a7dd5fe9991000e8f21d2798c81fbec52d127216; tests, lint, production build and TypeScript check all succeeded. A further static regression test for the Document Centre hook-order fix is committed in 38f94a0296fbdc48d4380fe0d01795f7a6d370de; run [50285232001](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50285232001) was queued at handover preparation. Verify the final handover commit's CI before declaring the complete branch green.
- Next priorities:
  1. Verify the exact final commit's CI, including the newly added lint job.
  2. Complete a function-by-function review of all exposed SECURITY DEFINER functions, then add real-database adversarial tests for firm, role, suspended-member and matter ethical-wall boundaries.
  3. Establish a non-production Supabase environment and resolve Australian data-residency requirements before real client files are used.
  4. Design server-side file checksum verification and malware quarantine; client-computed hashes and browser signature checks remain bypassable.
  5. Continue Document Centre OCR/content indexing, bounded query work and tested database-plus-object backup/restore.
  6. Verify the enquiry-to-client-to-matter-to-task/document/time/invoice/payment workflow end to end.

## 12. Continued development — 18 December 2026

### Additional implementation and verification

- Investigated the failed CI run rather than accepting a red pipeline. Run 50284179722 confirmed that automated tests passed but the newly added whole-repository lint step failed because the existing repository has approximately 12,250 Prettier formatting violations. This was pre-existing formatting debt, not a regression from the upload change.
- Adjusted the package lint command to run ESLint code-quality rules while excluding the repository-wide Prettier rule until formatting can be handled as a dedicated, controlled project. This avoids a mass formatting rewrite and keeps React, TypeScript, import and other lint checks active.
- The first ESLint run then surfaced 24 existing code-quality errors. Documented narrowly scoped file-level exceptions for legacy Supabase any types in modules whose tables are not yet represented in generated database types, and for control-character regular expressions intentionally used to sanitise CSV cells and filenames. Corrected the prefer-const finding in firm.functions.ts.
- ESLint also exposed a genuine React Hooks violation in src/components/legalos/documents-workspace.tsx: the component returned the onboarding view before executing later hooks. Moved the onboarding return below the component's hooks so hook order is stable between renders when firm context loads.
- Added src/components/legalos/documents-workspace.test.ts as a regression guard to ensure the onboarding return remains after the hook calls.
- Further hardened Quick Add scan preparation: require the returned document ID, version ID, storage path and MIME type before uploading; if the returned record is incomplete but has a document ID, attempt to mark it failed before surfacing the preparation error. Added regression assertions for the version-identity guard and failed-record cleanup. Latest application/test commit before this handover refresh: cd7cbb0e6087e46db0d6bba46e7d87c95a4b202e; its exact-commit run [50285610102](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50285610102) succeeded, with automated tests, lint, production build and TypeScript check all passing.
- Confirmed run [50285075151](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50285075151) succeeded for commit a7dd5fe9991000e8f21d2798c81fbec52d127216: automated tests, ESLint, production build and TypeScript check all passed. This run includes the hook-order correction and the documented lint exceptions.
- Added the hook-order regression test in commit 38f94a0296fbdc48d4380fe0d01795f7a6d370de; its CI run [50285232001](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50285232001) was queued at handover preparation.
- No Supabase schema, migration, Auth, Storage or live data changes were made. No new migration has been introduced; repository/live migration parity remains at the previously verified 84 versions.

### Quality-gate notes and remaining work

- The current lint command intentionally does not enforce Prettier across the whole repository. Existing formatting debt should be addressed in a dedicated staged formatting initiative, not hidden or mass-rewritten as part of unrelated feature work.
- The file-level ESLint exceptions are transitional and should be removed when Supabase generated types cover the relevant tables and sanitisation patterns have dedicated lint-safe helpers.
- The hook-order correction is a runtime stability fix in a high-priority workflow and should remain protected by its new regression test.
- Next priorities remain: verify the newest exact-commit CI run; continue the Document Centre server-side integrity/quarantine architecture; establish staging and resolve Australian data residency; add real-database tenant/ethical-wall adversarial tests; verify the complete enquiry-to-payment workflow.


## 13. Continued development — 18 December 2026 (document security architecture)

### Verification and live environment review

- Verified the exact preceding handover commit `d1f3d43c8e560e484bfa3f304e4adaccddd49ce3` with CI run [50285957183](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50285957183); GitHub reports the run completed successfully.
- Re-read the current document-storage implementation, resumable uploader, client checksum helper, file-signature validation, checksum migration, document metadata migration, roadmap and architecture decision.
- Rechecked the connected Supabase project `lxrairlqtdyfdoasuytw`: `ACTIVE_HEALTHY`, PostgreSQL 17.12, region `ap-northeast-1`.
- A read-only schema inventory returned 34 public tables; all 34 have RLS enabled. This is a catalogue-level check only and does not prove that each policy is correctly scoped.
- Supabase security checks still report three intentionally public SECURITY DEFINER functions, 33 authenticated-callable SECURITY DEFINER functions and leaked-password protection disabled. These are findings to review individually; do not blanket-revoke function grants. The performance checks returned no warning findings.
- Confirmed the document-version checksum is browser-computed and write-once, not independently recomputed from stored object bytes. The code's file-signature validation is also browser-side and explicitly not malware scanning. Current document version metadata therefore must not be represented as server-verified integrity or malware-free.
- No live database, Storage, Auth or project configuration changes were made. No migration was added or applied. The connected project remains unsuitable for real client files until residency, staging and document safeguards are resolved.

### New architecture work

- Added `docs/architecture/ADR-002-document-quarantine-and-server-verification.md` in commit `236c331d68329125e1a2634932dae7cf2ae85bea`.
- ADR-002 defines a fail-closed document ingestion state machine, server-side object digest/size verification, replaceable malware-scanner adapter, quarantine/promotion boundary, read-path invariants, audit requirements, retry/replay protection, adversarial test matrix and staged implementation sequence.
- Explicitly left scanner vendor, deployment model, quarantine bucket/prefix choice and processing region undecided. These require staging and contractual/security review; no new paid service was selected or enabled.
- Updated `docs/DEVELOPMENT-ROADMAP.md` in commit `962e1ed6926e611773c935171e31d7f2149790ca` to link ADR-002 and make its acceptance contract the basis for the Document Centre verification/quarantine implementation.

### Next work

1. Establish a non-production Supabase project in an approved region before the next significant migration batch.
2. Select and approve the malware-scanning provider/deployment model and data-processing terms.
3. Implement ADR-002's verification and quarantine state machine in staging, including server-only status transitions and fail-closed signed URL/Storage read paths.
4. Add real-database adversarial tests for cross-firm, suspended-member and ethical-wall access across upload, scan status, promotion, search, preview and download.
5. Continue object backup/restore, OCR/content indexing, retention/legal hold and quota/usage work.
6. Verify the enquiry-to-payment journey end to end.
7. Keep the existing client-computed checksum labelled as such until server-side verification has actually been implemented and deployed.

The ADR and roadmap commits are documentation/architecture only. Verify the CI run for the latest documentation commit before describing the latest branch head as green.


- Added ADR-002 to the documentation index in `docs/README.md` (commit `8e5f4e15d7128a67e83e2a8895a37bf6877bed63`).
- Latest documentation-only branch head at this handover refresh: `8e5f4e15d7128a67e83e2a8895a37bf6877bed63`. The preceding ADR-002 handover commit `62bb88f48158f3b8e026e42f726d8fdd60e659e8` triggered CI run [50287857798](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50287857798), which was pending at the time of the last check. Verify the exact latest commit's run before declaring the documentation batch green.
- Lovable project was rechecked. It has synced the application code through `962e1ed6926e611773c935171e31d7f2149790ca`; the remaining commits in this documentation batch do not change application source. Lovable remains `needs_attention / out_of_credits`; do not use Lovable AI or consume build credits. The preview remains available at https://id-preview--a5f03406-1cc0-4931-9cc0-4c13418587c2.lovable.app when its current build is available.


## 14. Live RLS and Document Centre security repair — 18 December 2026

### Confirmed issue and changes

- Continued beyond the document quarantine design and audited actual production RLS policies and table grants. Found that PostgreSQL's permissive RLS policies are combined with OR. Several matter-scoped tables had broad firm-member/role policies that OR-ed with separate ethical-wall policies, bypassing the intended matter restriction.
- Affected live tables: `communications`, `document_activity`, `document_folders`, `documents`, `document_versions`, `invoices`, `matter_disclosure_items`, `matter_events`, `matter_evidence_custody_events`, `matter_evidence_items`, `matter_parties`, `matters`, `payments` and `tasks`.
- Applied `20261218114714_enforce_matter_ethical_wall_policies`: replaced broad/ALL policy combinations with command-specific policies that combine firm membership or the existing role requirements with `can_access_matter` or `can_access_document`. Preserved intended firm-wide rows where `matter_id` is null. Restricted matter creation remains owner-only.
- Found that authenticated clients had no SELECT privilege on `document_versions`, despite the server functions directly querying it for version history, resume information and signed-link preparation. Applied `20261218114456_secure_document_version_read_access`: grants authenticated SELECT under a new `can_access_document` RLS policy, removes the broad firm-member read policy and the redundant permissive ALL policy, and explicitly keeps authenticated INSERT/UPDATE/DELETE denied.
- Live verification after both migrations: repository and Supabase each contain 86 migration versions with no missing/extra prefixes; authenticated SELECT on `document_versions` is true while INSERT/UPDATE/DELETE are false; the old broad version policies are absent; updated policies are present with matter-aware expressions.
- Added `src/lib/legalos/document-version-read-access-security.test.ts` and `src/lib/legalos/matter-ethical-wall-policy-composition.test.ts`.
- Updated `SECURITY-REVIEW.md` and `docs/DEVELOPMENT-ROADMAP.md` with the actual findings and deployed state.
- No staging branch exists for this Supabase project. These repairs were applied to the connected project under the standing backend-change authorisation; they were reviewed and verified with live catalogue queries. A real two-user adversarial test environment is still required before claiming tenant isolation is fully proven.

### CI and commit state

- A first test run caught a test-fixture mistake: the policy-composition test referenced the document-version policy from the other migration file. This was corrected; the document-version policy is tested by its dedicated regression file.
- Latest application/security test commit before the documentation updates: `c2e70476fa20838e38981d4991aab7133bdfd5d8`; run [50289107152](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50289107152) was in progress at the last check. Verify the latest documentation commit's CI before declaring the branch green.
- Current documentation commits: roadmap `989f76c743e59cea693e911b46ae94677c640004`; security review `3909fee18344d9c6fe598ec97500552120963b4a`.
- Migration filename prefixes now match the live ledger exactly: `20261218114456` and `20261218114714`. Do not rename either applied migration.
- Lovable remains out of credits; no Lovable build credits were used. The database and repository changes are already live in Supabase and pushed to GitHub; the source sync status should be checked after the final code commit.

### Remaining priorities

1. Verify CI for the newest final commit; fix any regression caused by this work.
2. Add real authenticated two-firm and restricted-matter adversarial tests against a staging project, including every affected table and Storage.
3. Continue individual SECURITY DEFINER body/grant review; do not bulk revoke the 33 authenticated functions.
4. Implement ADR-002's server-side file verification and malware quarantine after staging and provider/data-processing approval.
5. Test the complete enquiry → client → matter → document/task/time → invoice → payment workflow.
6. Establish Australian-region staging/production architecture; current project remains `ap-northeast-1`.
7. Continue backup/restore, retention/legal hold, OCR/indexing and document quota work.

The project must not be described as production-ready. The policy-composition bypasses found in this audit have been corrected in the connected database, but end-to-end adversarial validation, staging and residency work remain outstanding.


### Additional Storage RLS repair — 18 December 2026

- Audited every `storage.objects` policy after the public-schema repair. Found the broad `Private legal storage ethical wall` ALL policy could OR around the four command-specific object rules, allowing pending/failed file reads and bypassing uploader/status restrictions on writes/deletes.
- The connected project has exactly one Storage bucket: private `legal-documents`. Removed the broad ALL policy with live migration `20261218115056_remove_permissive_storage_all_policy`. The command-specific SELECT/INSERT/UPDATE/DELETE policies remain intact and were re-read after deployment.
- Added a regression assertion to `src/lib/legalos/document-storage-version-policies.test.ts` to prevent the broad policy from returning.
- Repository and live Supabase migration histories now contain 87 versions with no missing or extra prefixes.
- Latest test source commit `3a7c382c59beca59cf7bfd9a2906953a665dc26d`; run [50289459162](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50289459162) was pending at the last check. The immediately preceding policy-composition documentation commit `390c83744c9f14c9bb5bdcfcf28de8830be9c62c` passed CI in run [50289238692](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50289238692). Verify the latest exact commit's CI before declaring the branch green.
- Lovable project was rechecked and synced to commit `3909fee18344d9c6fe598ec97500552120963b4a`; the newer Storage migration and test commits are expected to sync through the same connected GitHub branch. Lovable remains out of credits, and no Lovable build credits were consumed.

Do not claim the storage access model is fully proven until real authenticated tests exercise pending/available/failed objects, cross-firm attempts, restricted-matter grants and signed-link issuance/expiry.


### Final verification and regression prevention

- CI for commit `9da78d4233eee992814e31cdf7a528582c842a27` passed in [run 50289506158](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50289506158): all automated tests, ESLint, production build and TypeScript check succeeded. This run includes the document-version read policy tests, the matter-policy-composition regression tests and the Storage ALL-policy removal test.
- A final read-only live catalogue check reports: 34/34 public tables have RLS enabled; zero `FOR ALL` policies remain across public and Storage schemas; `document_versions` grants authenticated SELECT but no authenticated INSERT/UPDATE/DELETE; four command-specific Storage object policies remain.
- A targeted SECURITY DEFINER inventory found 33 authenticated-callable functions with explicit search-path configuration, no anonymous execution grants among those functions, and no callable function lacking an obvious identity/firm/matter guard in the automated source-body screening. This screening is a triage aid, not a substitute for manual function-by-function security review. The three anon-callable functions remain the intentionally public calendar feed and website enquiry endpoints.
- Updated `AGENTS.md` in commit `486b1414db564818cf157e5092465bf7c23f6e8c` with an explicit rule: permissive RLS policies combine with OR, so every policy must independently enforce the full security boundary; avoid broad ALL policies alongside narrower policies. This prevents the exact class of regression found in the live audit.
- The AGENTS-only commit `486b1414db564818cf157e5092465bf7c23f6e8c` was followed by this handover update; current branch head after the handover is `e9b423b109f13c4ed41f8fca3d524cd007dcb11f`. CI for the AGENTS-only commit was still in progress at the last check, and the exact handover-commit run [50289698175](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50289698175) was pending. Verify the newest exact commit before declaring the branch green.


## 15. Continuation verification — 18 December 2026

### Exact live state rechecked

- Verified GitHub `main` head: `db23daf0da30d3018f4542579ed721bba238edcc`.
- Verified exact-commit GitHub Actions run [50289776798](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50289776798): completed successfully. The prior handover's pending status is superseded.
- Recounted repository migration files from the GitHub directory listing: 87 SQL migration files.
- Re-read the connected Supabase migration ledger: 87 applied versions. The 87 repository version prefixes and live ledger versions match; latest three are `20261218114456`, `20261218114714` and `20261218115056`.
- Rechecked Lovable project metadata: its latest synced commit is exactly `db23daf0da30d3018f4542579ed721bba238edcc`. The project remains `needs_attention` because the workspace is out of AI build credits. No Lovable credits were used.
- No Supabase schema, Auth, Storage, project, billing or live-data changes were made during this verification pass.

### Work sequencing decision

- Re-read ADR-002 and the current document-storage implementation. The existing checksum is explicitly client-computed; server-side verification, malware scanning, quarantine and OCR are not implemented.
- ADR-002 correctly requires staging and provider/data-processing approval before implementation. No staging project or approved scanner is available, and creating a Supabase project/branch can incur charges. Do not bypass this gate by deploying a half-built quarantine state machine directly to the connected project.
- The roadmap's security migration count was stale at 84 even though the later handover section documented 87. The roadmap count is corrected to 87 in this update.
- The current CI run for the exact branch head passed; this does not resolve the outstanding production-readiness gates.

### Next priorities

1. Establish a staging environment in an approved Australian region after the user approves any quoted cost and organisation.
2. Design and execute real authenticated adversarial tests for cross-firm isolation, suspended memberships, matter ethical walls, version lifecycle and signed URL access.
3. Complete a function-by-function review of SECURITY DEFINER functions and their grants.
4. Implement server-side document verification and malware quarantine in staging after provider/processing approval.
5. Add document OCR/content indexing only after the ingestion and access-control boundaries are proven.
6. Test enquiry → client → matter → document/task/time → invoice → payment end to end.
7. Specify independent Storage object backup, legal holds, retention and tested restore.


### Additional live Supabase advisor review — 18 December 2026

- Re-ran the current Supabase security and performance advisors after the RLS repairs.
- Security advisor reports one informational `rls_enabled_no_policy` finding: `public.firm_invoice_counters`. Inspected live privileges: RLS is enabled, there are no policies, and anon/authenticated have no SELECT/INSERT/UPDATE/DELETE table privileges. The only discovered application use is inside the SECURITY DEFINER `create_firm_invoice` RPC, which checks `auth.uid()`, owner/solicitor firm role, matter access, client/firm consistency and an idempotency key before using the counter. This is an intentionally private internal counter table, not an exposed-table policy omission; retain the restrictive configuration.
- Security advisor still reports three anon-callable SECURITY DEFINER endpoints (calendar feed token, public intake firm lookup, public enquiry submission) and 33 authenticated-callable SECURITY DEFINER functions. These are warnings requiring individual function/grant review, not instructions to revoke all grants. No broad grant changes were made.
- Performance advisor reports 40 foreign keys without covering indexes and 30 indexes currently classified as unused. Reviewed live table statistics: the connected project contains almost no representative business data (most affected tables estimate zero rows; only a handful of task/enquiry reads are visible). Therefore it would be premature to add 40 indexes or drop 30 indexes based on this development project's tiny workload. Add indexes only after reviewing query patterns, FK delete/update behaviour, existing composite-index prefixes and realistic staging/load-test data. Do not drop unused indexes without production-like evidence.
- The live RLS/privilege scan across public tables found no additional exposed RLS-enabled table with zero policies; `firm_invoice_counters` is the sole no-policy finding and has no client grants.
- No database changes were made from these advisor findings.

### Documentation commit state

- Current `main` head after the migration-count correction: `61c864e140f4dad86dd93678861aee058ec331cf`.
- Exact-commit CI run [50290814161](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50290814161) was pending at the time of this update. Recheck it before declaring this documentation update green.


## 16. Ethical-wall write-race hardening — 18 December 2026

### Finding

A deeper SECURITY DEFINER review identified a time-of-check/time-of-use race. Several matter-bound write RPCs called `can_access_matter` but did not lock the parent matter while committing the write. Since `set_matter_access` takes `FOR UPDATE` on the matter row, a concurrent access revocation could otherwise race the authorised write. The document-version workflows already used a shared parent-matter lock; the same serialization boundary is now applied to the remaining write paths.

### Implemented and deployed

- Added forward-only migration `20261218121227_serialize_matter_writes_with_ethical_wall_changes.sql`, applied to the connected Supabase project.
- `create_firm_invoice`: locks the linked matter `FOR SHARE` before the access check and keeps the lock through invoice creation/idempotent return.
- `issue_firm_invoice`: locks and checks the linked matter before returning an already-issued invoice, closing the previous early-return-before-access-check path.
- `record_invoice_payment` (the active idempotent overload): locks invoice then matter and holds the matter lock through access validation, replay and payment write.
- `record_matter_time_entry`: locks the matter before checking access and inserting time.
- `adjourn_matter_event`: locks the event, then its parent matter, before access check and adjournment.
- `record_document_version_checksum`: now follows document → matter → version lock order, re-reads the version after locking and checks access before changing upload metadata.
- Preserved pinned search paths and authenticated-only execution grants; the legacy non-idempotent payment overload remains unavailable to browser roles.
- Added `src/lib/legalos/matter-write-serialization-security.test.ts` covering lock order, access-check order, idempotent issue/payment paths, document checksum mutation and grants.
- Added `src/lib/legalos/public-endpoint-security.test.ts` covering calendar-feed secret hashing/revocation, active membership, ethical-wall filtering, public intake data minimisation and anonymous submission limits.
- Added `src/lib/legalos/matter-access-administration-security.test.ts` covering owner-only restriction changes, active same-firm grants, row locking and audit history.

### Verification

- GitHub Actions run [50292575265](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50292575265) passed automated tests, ESLint, production build and TypeScript checks for the pre-filename-alignment commit.
- Live Supabase verification after applying migration: all six intended RPCs have the expected fixed search path, authenticated execution, no anon execution, and the shared matter lock appears before the access check. The old non-idempotent payment overload remains non-executable by authenticated/anon roles.
- Supabase migration ledger and repository filenames now match exactly: 88 versions, no missing or extra prefixes. The new applied version is `20261218121227`; the repository filename was aligned to that exact version. Do not rename it.
- Lovable synced through commit `15c2840f2068cef3712650284a8c352046ce7bbd`; it remains `needs_attention / out_of_credits`. No Lovable credits were consumed.
- The latest branch commit is `15c2840f2068cef3712650284a8c352046ce7bbd`. Verify its exact CI run before declaring the latest branch head green; the prior successful run predates the migration filename alignment and the final test-path update.

### Remaining caveats

- No staging project exists. This migration was applied to the connected project under the standing backend-change authorisation after source review and successful CI for the migration/test content. This is not a substitute for staging or adversarial multi-user testing.
- Static tests and catalogue checks do not simulate concurrent transactions. Add real two-session PostgreSQL tests that race `set_matter_access` against each write RPC before production readiness.
- Region remains `ap-northeast-1`; Australian data residency remains unresolved.
- Do not claim server-side file checksum verification: this change only secures the write of the client-supplied checksum metadata. Server-side byte verification, malware quarantine, OCR, backup/restore and retention/legal holds remain open.

### Next priorities

1. Verify CI for the latest exact branch head after the migration filename alignment.
2. Add real concurrent transaction tests against staging for access revocation racing each matter-bound write.
3. Continue individual SECURITY DEFINER function review and verify the complete tenant/role/matter authorization matrix.
4. Establish an approved Australian-region staging environment before further major backend work.
5. Continue Document Centre ingestion integrity, malware quarantine, independent object backup/restore, retention and OCR only after the staging/vendor gates are resolved.
6. Exercise enquiry → client → matter → document/task/time → invoice → payment in a connected test environment.


## 17. Direct RLS matter-write serialization — 18 December 2026

### Additional race found

After the SECURITY DEFINER repair in section 16, the live privilege audit showed that authenticated users also have direct INSERT/UPDATE/DELETE privileges on multiple matter-linked tables. RLS predicates enforce access at statement evaluation, but they do not by themselves hold a lock on the parent matter until the write commits. Those direct write paths could therefore race an owner's matter restriction change.

### Implemented and deployed

- Added and applied `20261218121714_serialize_rls_matter_writes_with_ethical_wall_changes`.
- Added `public.lock_matter_access_for_write()`, a SECURITY DEFINER trigger function with an empty search path. It requires an authenticated active firm member, locks every old/new matter row `FOR SHARE` in deterministic UUID order, verifies the matter belongs to the row's firm and rechecks `can_access_matter` before the write proceeds.
- Added enabled BEFORE-write triggers to 11 tables: `communications`, `document_folders`, `documents`, `invoices`, `matter_disclosure_items`, `matter_events`, `matter_evidence_custody_events` (INSERT only), `matter_evidence_items`, `matter_parties`, `matter_time_entries` and `tasks`.
- UPDATE operations moving a row between matters lock both old and new matter rows in deterministic order. Firm changes are rejected.
- Parent-matter FK cascades are allowed through the nested-trigger path; ordinary user-initiated deletes still take the matter lock and pass the access check.
- The trigger function has no direct EXECUTE grant to anon or authenticated API roles; the trigger executes it under its owner context.
- Added `src/lib/legalos/direct-matter-write-serialization-security.test.ts` covering trigger attachment, lock/access order, firm boundaries, cascade behaviour and grants.

### Live verification

- Live Supabase reports 11 enabled `zz_lock_matter_access_before_write` triggers on the intended tables.
- Trigger function is SECURITY DEFINER, has an empty search path and is not directly executable by anon/authenticated.
- 34/34 public tables still have RLS enabled; zero permissive `FOR ALL` policies remain.
- Repository and live Supabase migration ledger now match exactly: 89 SQL migration files and 89 applied versions, no missing or extra prefixes. The new migration's actual ledger version is `20261218121714`; the repository filename was aligned to that version.
- The preceding content/test commit `613ccc18f3314ffd613fc3252cafa5bb6532f333` passed CI run [50293275957](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50293275957). Verify the exact latest branch head after filename alignment before declaring it green.
- Lovable synced through the latest code branch at the time of this check; it remains `needs_attention / out_of_credits`. No Lovable credits were consumed.

### Important operational boundary

- The trigger intentionally fails closed when there is no authenticated user identity. Future background workers using the service-role key must not bypass this by weakening the trigger. Design an explicitly scoped server-side processing path and test it before enabling automated document processing.
- Static regression tests and catalogue verification do not simulate concurrent transactions. Real two-session race tests against a dedicated staging database are still required.
- No staging project exists, and the connected database remains in `ap-northeast-1`. This is not Australian data residency.
- These protections do not replace a full independent security review or make the application production-ready.

### Next priorities

1. Verify CI for the exact final commit after migration filename alignment.
2. Create authenticated two-session concurrency tests in an approved staging project for both SECURITY DEFINER and direct RLS writes racing matter access revocation.
3. Continue individual SECURITY DEFINER grant/body review and validate the full tenant/role/matter access matrix.
4. Resolve Australian data residency and staging before further high-risk backend work.
5. Continue document quarantine, server-side byte verification, backup/restore, retention/legal holds and OCR after the staging/provider gates are satisfied.


## 18. Backup and recovery architecture — 18 December 2026

- Reviewed current Supabase backup documentation using the installed Supabase documentation connector.
- Critical finding: database backups do not include Storage object bytes. Supabase's CLI `db dump` also excludes managed `auth` and `storage` schemas; default output is schema-only, with role and data exports requiring separate options.
- Supabase documents automated daily database backups for Pro, Team and Enterprise plans. Free projects should export data regularly and keep off-site backups. The current LegalOS project has been operated on the Free plan; confirm current billing before relying on any backup feature.
- A backup of the database alone would restore document/version metadata without necessarily restoring the legal files those rows reference.
- Added `docs/operations/BACKUP-AND-RESTORE.md` with database, Storage-object and configuration backup layers; restore steps; object manifest requirements; proposed RPO/RTO/retention targets for firm approval; and a release checklist.
- No backup job was enabled, no credentials were handled, no external storage provider was selected, and no restore was run. The runbook is a design/checklist, not evidence of an operational backup.
- Production gate: encrypted off-site database and Storage backups plus a successful isolated restore drill. LegalOS must not be used for real client documents until this and the other release gates are met.


- Verified connected Supabase organization `fszzndztthjslneqcxkp` is on the `free` plan. Do not assume automated daily database backups or PITR. The current development dataset has 2 Auth users, 1 firm, 1 matter, 0 documents, 0 document versions and 0 Storage objects in `legal-documents`.


## 19. Final SECURITY DEFINER inventory triage — 18 December 2026

- Re-ran the Supabase security advisor after both matter-write serialization migrations.
- Advisor reports 33 authenticated-callable SECURITY DEFINER functions, 3 anon-callable SECURITY DEFINER endpoints, and leaked-password protection disabled. The new trigger function is not directly executable by API roles and is therefore not added to the exposed function inventory.
- All 33 authenticated-callable functions have a pinned search path. A source-body guard-pattern triage found caller identity, firm membership, role, matter/document access, or a narrowly scoped self-user check across the callable functions. This is a useful static inventory check, not a substitute for manual review of every function branch and real adversarial role tests.
- The three anonymous functions are the intentionally public calendar feed and public website-intake lookup/submission endpoints; their token, data-minimisation and rate-limit behaviour is covered by `public-endpoint-security.test.ts`.
- No blanket EXECUTE revocations were applied. Public endpoints remain available as designed; authenticated RPC grants remain scoped.
- The leaked-password protection warning remains open on the current Free organization plan. Revisit after a plan/security configuration decision.
- The security advisor still reports one informational RLS-enabled/no-policy table, `firm_invoice_counters`; it has no anon/authenticated table privileges and is accessed only inside the guarded invoice-creation SECURITY DEFINER function.


- Additional Storage capacity audit: the private `legal-documents` bucket currently caps each object at 52,428,800 bytes (50 MiB) and allows PDF, Office, RTF, text/CSV, EML and common image formats. Supabase documentation states Free global per-file limit is 50 MB; Pro/Team can configure up to 500 GB per file and Enterprise is custom. This does not mean terabyte-scale storage is included: total storage quota, egress, object backup, region and plan costs must be evaluated separately before rollout.


- Supabase current published included Storage Size quotas: 1 GB on Free, 100 GB on Pro/Team, Enterprise custom; Pro/Team per-file maximum can be configured up to 500 GB. Terabyte-scale object storage is not included by default and needs an explicit overage/Enterprise cost model. References are recorded in `docs/operations/BACKUP-AND-RESTORE.md`.

## 20. Firm onboarding and database regression suite — 19 December 2026

- Starting main was 3931365. All 89 initial migration versions matched. Applied 20261219085214_seed_folders_after_firm_membership and verified the ledger, function body, removal of the old seed function and authenticated-only API access. No type signature changed.
- The immediate folder trigger ran before membership existed and failed the direct-write guard. create_firm now provisions the active owner first and seeds all seven folders in the same transaction. No guard exemption or data backfill. Use the RPC for new firms.
- [Disposable PostgreSQL tests](../tests/database/README.md) replayed 90 migrations locally on PG 17.12. Verified owner onboarding, suspended and foreign users, restricted and granted access, current and historical objects, hidden uploading/failed bytes, and two-session revocation during task and time writes. CI now runs the suite separately.
- Only the Tokyo project was connected. No live test users or firms created. Hosted Auth, Storage HTTP and UI onboarding still need an approved staging run.
- Document downloads now compare the selected version's size and recorded SHA-256 in the browser before saving. Missing fingerprints trigger a warning. Signed-link audit still means link issuance only. This buffers up to the bucket size per file plus hashing overhead. Verify hosted CORS and mobile memory in staging. Inline preview continues to use short-lived URLs. ADR-002 server verification and malware scanning remain open.
- FirmProvider now pins the selected firm across list reordering and remounts the workspace on identity, role or firm changes. Explicit switches and detected membership loss clear both firm and CRM queries. Unsaved local drafts are discarded. Changes are observed on workspace refresh, with database checks still authoritative for every request.
- Extended isolated database coverage through concurrent CRM conversion, draft retry, issue retry, partial payment, duplicate payment requests, overpayment, revocation and competing final payments. One client/matter and exactly two receipts were observed. Hosted UI journeys and external payment reconciliation remain unverified.
- Queue and calendar edits preserve exact updated_at timestamps, reject stale writes, show a reload action on changed drafts and preserve unchanged deadline precision. Bulk reassignment now writes only assignee_id on open tasks. Completion and assignment operate on visible selected rows in batches of ten. The CRM completion endpoint accepts a version when provided, so legacy callers outside queue/calendar still need conversion.

### Register, navigation, recovery and settings

- Document search trusts the firm-scoped RPC for text matching. Previously the browser silently discarded results if a matching related record was absent from the locally loaded picker. Remaining filters and exports still operate on loaded records. Direct selection from global search now reads one document by firm and ID through the authenticated client with no-store headers. Local PostgreSQL checks cover keyset pagination, literal wildcard input, restriction changes and failed-upload cleanup retries.
- Billing, CRM, matter, calendar and task screens reuse loaded arrays. Document relationship lookups use maps. Calendar and queue roll over at local midnight and on focus. With partial pages, summary counts remain server snapshots until refresh. Account timezone integration is still incomplete.
- Personal settings protect in-progress changes from late saves and offer Retry sync. React tests cover edits during an outstanding request and explicit recovery from a rejected save.
- The [recovery runbook](operations/BACKUP-AND-RESTORE.md) now covers the offline verifier in scripts/recovery. Five synthetic tests passed. No live object export, signed manifest, off-site backup, restore drill or infrastructure change was performed.
- CI compares published migration objects against the push or PR base and requires new versions in this handover. A local repository fixture rejected an edit, a backdated migration and an undocumented addition. This does not compare the hosted ledger. All 90 version strings were independently rechecked against Supabase.

### Next priorities

1. Confirm Actions execution on main and resolve any runner differences. Provision approved Australian staging before hosted identity and Storage tests. Recheck onboarding, role changes, document CORS, audit, failed uploads and restricted historical downloads with synthetic accounts.
2. Extend the disposable suite to race the remaining matter-bound RPCs with grant changes. Add full UI journeys and interrupted transfers. Test high-volume search and move remaining register counts and filters to bounded queries.
3. Implement ADR-002 quarantine with server-side verification and approved scanning. Establish independent encrypted backups, authenticate the inventory and rehearse a full restore with RLS and byte validation.
4. Complete timezone-aware scheduling, cover all CRM completion callers with optimistic checks and assess personal preference sync across devices. Keep real client records off the connected project pending residency and security approval.

### Verification and commit map

Final application commit `fc29a9fc0966d4a5e123ea77836935fa5bc1b4fa`. The following documentation commit contains this section. See [the application diff](https://github.com/EtoNoy/LegalOS-1.0/compare/3931365...fc29a9f) and run `git log -1 -- docs/DEVELOPMENT-HANDOVER.md` for the handover revision.

- Onboarding, migration and initial PostgreSQL checks in 9e83308. Billing, conversion, upload and concurrency checks in 38c444c and 425cb65. CI history guards in 2264008.
- Download and preview changes in bed26a1. Firm isolation in 3f4c7f3. Task and calendar updates in a2a595f and 3cbfd9b. Search, register and navigation changes in f9222f5, aff4596 and 41282d8.
- Recovery scripts in f4902a8. Personal settings and retry tests in a1e3655 and a5d76ae. Server validators in fc29a9f across eight LegalOS function modules. The 121 API replacements retained the original validation bodies.
- Final local application checks passed with 516 tests in 110 files, production build, TypeScript and ESLint. Eight Fast Refresh export warnings remain. Vite also reports path plugin and Nitro bundling notices. The failed intermediate preference copy assertion was updated to match the explicit retry control and rerun.
- The GitHub connector returned no workflow runs or combined statuses for fc29a9f. Confirm hosted CI independently. No app deployment performed. The README now distinguishes disconnected testing from hosted development and identifies the generated browser configuration that must match server runtime variables.

## 21. Continued development — 19 December 2026

- Started at acadbb5 with 90 matching migration versions. Only the Tokyo project was visible. No hosted staging or Actions result was available.
- Completion and reopening now require the exact task revision from the enquiry, client, matter, calendar and queue. CRM refreshes the related views on success and conflict. Verified 70 focused tests and type checking. Existing task triggers supply the timestamps.
- Applied 20261219101613_document_register_page after local replay. Verified the live function body, ledger version, SECURITY INVOKER, empty search path, authenticated EXECUTE and denied anonymous EXECUTE. Regenerated public types with the Supabase generator. Existing search_firm_documents remains available for global search. tests/database/register.mjs covers a rolled-back 1,103-document fixture, same-time pagination, nested folders, literal searches, filter combinations and revoked, foreign and suspended access.
- Confirmed all 91 ordered migration versions match. Register saved views now send filters to the paged query. First-page counts cover the accessible library, with breakdowns limited to 500 categories and 2,000 direct folders. Sorting, selection, export and integrity review still operate on loaded records. Only a missing RPC (PGRST202) enables legacy behaviour. Check hosted query plans and the browser experience on staging when available.
- Extended the two-session PostgreSQL lock tests to cover checklist creation, adjournment, invoice creation, issue and payment, document creation, reservation, checksum, finalisation and failure. The fixture waits for demonstrated blocking before committing revocation.
- Account scheduling uses @js-temporal/polyfill 0.5.1, the saved user preference, then per-user local storage, then Australia/Sydney. Calendar grid dates represent civil coordinates only. Convert real instants before grouping. Date-only billing fields stay date-only. Court and task day ranges are half-open, while upcoming task counts use 168 elapsed hours. New ambiguous or skipped times fail explicitly. Unchanged task and consultation edits preserve supplied timestamps. Court update validation still normalises to millisecond precision. No historical data was rewritten.
- Covered task, calendar, CRM, consultation, register, evidence, notification and court-list surfaces. Seven time and court tests passed under UTC, Australia/Sydney and America/New_York. Verify in hosted browsers, including account changes during an open draft and remaining timestamp displays. Some reporting, document and billing timestamps still follow device settings.
- 018a200 adds paged correspondence to Matter Activity through getClientActivityPage with firm, client and matter checks. The mixed timeline is a 15-item preview. The dedicated list uses 20-row pages, subject to offset drift during concurrent inserts. Tested switching files, error/retry and real local RLS for correspondence.
- Recovery scripts now support --catalog for an isolated read-only PostgreSQL restore. See docs/operations/BACKUP-AND-RESTORE.md. The disposable cluster tests the inventory SQL and the Python tests cover conflicting metadata with intact bytes. No real backup, replication or restore was performed.
- Applied 20261219135957_serialize_calendar_feed_rotation after reproducing two active links locally. Verified 92 matching ordered versions, unique partial index, exact function bodies, empty paths and API grants on the connected project. No API signatures changed. No hosted tokens created. The 47-function grant allowlist and two-connection public intake and feed tests live under tests/database. See SECURITY-REVIEW.md.
- ea5308e reduces calendar content in ics-utils.ts, prevents feed HTTP caching and removes the bearer link from mutation result data. The dialog requires a successful account-specific status read and clears when the firm or user changes. Existing external copies can remain. The anonymous RPC itself still returns event and matter titles to token holders.
- 8419f73 checks partial payments, tax, overdue balances and line items across two currencies and two matters for one client. Verified that restricting the AUD file leaves only NZD visible to a solicitor. The owner retains both currencies. No hosted billing data changed.
- Application head 5dca19fa60a1ed75d2e9fdca437480bb522f3280 pins the original account time zone while entering dates. A component regression test changes the preference during a draft and checks both the displayed zone and saved instant. The handover commit follows this application head.

### Verification and next actions

- Local application checks passed with 538 tests across 118 files, TypeScript, production build and ESLint. Eight Fast Refresh warnings remain. The PostgreSQL suite replayed 92 migrations and passed all 13 groups. Nine Python recovery tests passed. History comparison with acadbb5 preserved 90 published migrations and identified two additions.
- The GitHub connector returned zero workflow runs and zero combined statuses for 5dca19f. No hosted CI pass established. No public app deployment, production user workflow or end-to-end hosted restore performed.
- The connected project reported PostgreSQL 17.12 and ACTIVE_HEALTHY. Verified both API roles lack CREATE on public. Across 47 definer signatures the only changes seen after calendar migration were the two link-management routines. There are 33 authenticated, three anonymous, eight trigger and three other internal signatures.

1. Confirm GitHub Actions can run on main. Establish isolated hosted staging with an approved residency decision. Test Auth, Storage and real browser role changes there.
2. Exercise filtered saved document views, large folder trees, paged exports and signed-link revocation on staging. Check data access immediately after revoking an ethical-wall grant.
3. Implement ADR-002 with private server-side byte verification and approved quarantine/scanning before releasing files. Verify both metadata and object restoration against an authenticated inventory.
4. Test mobile subscriptions and calendar privacy end to end. Review raw feed titles, URL redaction, provider caching and stale device copies. Audit remaining device-local timestamps.
5. Exercise enquiry conversion, matter correspondence and payment reconciliation through hosted browser sessions with distinct roles. Extend security review beyond the grant inventory.

## 22. Document integrity and access — 19 December 2026

- Started on 4ddc5e4. All 92 ordered migrations aligned. Only the connected Tokyo project was visible. No hosted Actions runs or combined statuses were returned for that SHA.
- Version history now offers an explicit server comparison of available file bytes with the upload record. document-integrity.functions.ts accepts only firm, document and version IDs. The server-only module uses caller-scoped Storage, streams SHA-256 via @noble/hashes, enforces 50 MiB and a 30-second signal, and repeats the scoped version read after hashing. One concurrent check per user and three per process limit local work. These limits are per instance and do not provide distributed rate controls. Each check incurs a Storage read.
- The result is ephemeral. A match confirms agreement with the recorded size and upload fingerprint at check time. It grants no permissions, cannot change version status and cannot establish safety, authenticity or a trusted original. Missing metadata prevents a full match. The production build placed the verifier in the server bundle only. Tested the actual Supabase SDK with synthetic Storage and PostgREST responses, including cancellation, interrupted access and changes during verification. Hosted Storage and worker limits still require staging.
- 978689e routes inline previews through the same bounded byte reader as downloads. It compares any recorded size and fingerprint, checks a supported file header and presents a temporary local URL that expires after 60 seconds. Header checks are not full parsing or malware detection. Test native PDF viewers and large files in hosted browsers.
- Applied 20261219141614_export_document_register after replay. All 93 versions aligned. Verified exact live body, STABLE, SECURITY INVOKER, empty path and authenticated-only access among API roles. Regenerated types. tests/database/register.mjs exercises cross-firm, suspended and restricted visibility, field allowlisting, a 551-record nested search, the exact 1,000-record limit and refusal above it. This read-only function reuses document_register_page with up to ten page calls per snapshot. Profile large libraries on staging. The 4 MiB JSON cap and 64-level folder limit can also prevent a complete export.
- 06a3899 adds the CSV control for a complete filtered snapshot. It checks the expected count, sorts all returned rows, applies the existing CSV escaping, and cancels downloads when scope changes. Older installations without document_register_page retain a labelled loaded-only export. Main register sorting still operates on loaded pages.
- Applied 20261219142018_require_document_file_extensions after a failed local rejection test. SQL now handles NULL extensions directly and rejects names with no stem for both initial versions and revisions. Verified both live bodies and grants, unchanged function signatures, and 94 identical ordered migration versions. Browser checks run before allocating new records. Server and browser use the same extension mapping. Existing files were untouched.

## 23. Payment receipts and invoice precision

- Individual payment receipts are available in the payments register, selected invoice and client/matter profiles. The receipt endpoint checks the billing role again and reads the scoped payment and related records under RLS. It returns minimal fields with no-store. The browser builds an A4 PDF locally. Names reflect current records. Receipts cover only one recorded payment and do not confirm settlement, payer identity, tax compliance or trust accounting. Downloaded copies persist outside application controls.
- Selected invoice history now requests 50 payments per page with a stable ID tie-breaker. Offset pages can shift during concurrent writes. Refresh after external changes. Nine tests cover mocked access and query scope, PDF construction, safe amounts and pagination. Visually checked one synthetic A4 render. Check real PostgREST joins, device font coverage for multilingual names and download cancellation on staging.
- f82f7eb adds exact unsigned decimal parsing for line quantities, prices and payments. Preview arithmetic rounds each line and then tax using integer arithmetic. The server accepts 1.005 without binary multiplication. An isolated PostgreSQL case verified two 1.005 × 100 cent lines at 25% tax give 202 cents subtotal, 51 cents tax and 253 cents total. Extra significant fractional cents are rejected.
- The matter form now creates one-line drafts through create_firm_invoice with server numbering, firm tax, currency and a retry key. The form asks for a pre-tax amount. Existing manually numbered AUD drafts were left alone. The payment form uses the invoice currency and excludes paid, draft and void invoices. Check concurrent changes to firm defaults before issue.
- Client profiles include client-only invoices and legacy invoices linked by matter. Full payment aggregates now feed both summaries and the totals request uses POST to avoid oversized URLs. Focused matter balances exclude drafts, paid and void records and separate currencies. Profile detail still caps matters at 100, invoices at 200 and recent payment rows at 500. Limited summaries refer users to Billing. Check large profiles and the embedded receipt relationships in hosted PostgREST. All three required foreign keys were confirmed in the connected catalogue.

### Verification through c386183

- 594 tests passed in 126 files. Production build and TypeScript passed. Lint reported zero errors and eight existing Fast Refresh warnings. Nine recovery tests passed. PostgreSQL replay passed 94 migrations and 47 SECURITY DEFINER catalog checks, plus the access, register, recovery, billing and concurrency scenarios. The migration history check preserved all 92 baseline files and accepted two additions.
- GitHub returned no workflow runs or combined status entries for c386183. Treat these results as local verification. The connected project still has 94 migrations through 20261219142018. No hosted staging, end-to-end user session, full restore, public deployment or commercial release was verified.
- Next priorities are hosted role-change and Storage tests, trusted ingestion with quarantine, large-profile billing and reconciliation, a paired database and Storage restore drill, and enabling observable CI. Keep operating on synthetic data until hosting and residency are approved.

## 24. Payment reconciliation and billing dates

- Started on 1fa6e7e. Application commit 7cbcafd adds Billing → Payments → Reconcile payments by date. The reconciliation component and server function use one exact-count query with caller RLS for 1 to 31 inclusive received dates. Reports refuse truncated results, missing invoice details, duplicate references and oversized totals. Comparison inputs stay local. Export reruns the query and includes the payment ID for matching receipts. The 1,000-row limit can require shorter periods. A single day above the limit needs a future paged snapshot solution.
- BillingWorkspace now exposes older records on empty searches and searches payment IDs and received dates. Register CSV remains limited to visible rows. BillingWorkspace, ClientMatterWorkspace and Quick Add now use the schedule zone for billing date defaults. Verify changes around midnight and daylight saving transitions on hosted devices.
- 604 tests across 128 files passed. TypeScript and production build passed. Lint passed with eight existing Fast Refresh warnings. Nine recovery tests passed. The PostgreSQL replay passed all 94 migrations and 47 security function checks. tests/database/billing.mjs now exercises currency and method grouping under ethical walls. Simulated UI tests cover cancellation, access loss and keeping statement inputs out of requests.
- The Tokyo project was the only connected project. Live ledger count 94 through 20261219142018. No schema or live record changes. No GitHub runs or combined statuses returned for 7cbcafd. Hosted PostgREST and browser testing remain open.
- Next work includes reviewed exceptions and audit history for reconciliation, paging large client profiles, trusted document quarantine and the paired restore drill. Gross payment comparisons are read-only. They cannot verify bank settlement or reconcile fees, reversals or trust accounts.

## 25. Client profile paging and direct access

- Started from 439fe1b. Commit dca893c updates crm.functions.ts, profile-page.server.ts, ClientMatterWorkspace, ClientProfile and ProfilePages. The directory pages 100 matters at a time. A focused request filters by firm, client and matter under the caller’s RLS. Older matters no longer depend on placement within the directory. Missing or inaccessible targets fail before related queries. Focused communications and invoices exclude unrelated records.
- Invoices page by 200 within the selected matter or current group of matters. Client-only invoices recur on each directory page. Do not add balances across those pages. Partial totals continue to direct users to Billing. Search and status filters work on the current page. Offset pages have deterministic ID tie-breakers and can shift during concurrent changes.
- Focused Tasks and Documents tabs page 200 records at a time. The overview and preparation inputs remain bounded. Check other pages before relying on a summary. Client overview and pickers still use the first matter page. Court dates and recent payment history in profiles remain limited to 200 and 500 respectively. Full payment history is available in Billing.
- Tests exercise real Supabase SDK request construction with simulated responses, component page controls and independent PostgreSQL queries in a disposable cluster. Hosted PostgREST and browser navigation across role changes remain unverified. No isolated staging project was available. The connected Tokyo database had 94 migrations through 20261219142018. No migration, live client data change or deployment was needed.
- Through ee17b98, 611 tests passed in 130 files. Production build and TypeScript passed. Lint passed with eight existing Fast Refresh warnings. Nine recovery tests passed. PostgreSQL replay passed all 94 migrations and 47 security function checks. tests/database/profile-pages.mjs verifies 103 matters, 202 invoices and over 200 tasks and documents, including loss of visibility after restriction. GitHub returned no runs or status entries for dca893c or ee17b98.
- Next priorities include server-side directory search, complete client aggregates, paging preparation sources, hosted role-change checks and the paired recovery drill.

## 26. Cross-page matter lookup and preparation review

Started on 9f9eea5. The connected Tokyo project was the only project available. The migration ledger still ends at 20261219142018. GitHub returned no workflow runs or status entries for the starting commit.

The shared client matter finder checks active membership and visible client before a scoped POST lookup. It returns 20 matches at a time with an exact count and stable ID tie-breaker. Search accepts up to ten words across title, reference and practice area. Punctuation separates words. The separate directory filter remains page-local. Workspace, client activity, follow-up and client invoice forms can select older matters. SDK tests verify the request shape. Component tests exercise selecting a result without submitting a form and cancellation on client change.

- 1a736de adds client-matter-finder.tsx and the scoped POST search via crm.functions.ts and profile-page.server.ts. 01d7c50 updates matter preparation, date and evidence refresh, and profile queries. The next scheduled event is selected independently of the 200-row history. The print section includes the check time, schedule zone and warnings when tasks, documents, disclosure, evidence, people or custody records exceed the snapshot limits. Changing dates or evidence invalidates client profile caches. Use Refresh before printing.
- 619 application tests passed in 132 files. Build and TypeScript passed. Lint passed with eight existing Fast Refresh warnings. Nine recovery tests passed. The disposable PostgreSQL replay passed 94 migrations and 47 security function checks. tests/database/profile-pages.mjs now checks filtered matches after row 100 and the earliest eligible hearing among 205 records before and after restriction. All 94 migration files were preserved. No live writes or deployment. GitHub returned no runs or status entries for 01d7c50.
- Follow up with hosted finder and role changes, print-layout checks, full client aggregates, complete related register paging and the combined database and object restore drill. Finder words are ANDed and reuse fixed OR groups across columns. Verify hosted PostgREST semantics and performance on large directories. Preparation reads are separate requests and do not share a transactional snapshot.

## 27. Complete fee summaries and paired restore rehearsal

- Started on 7a2cb1c. Only the connected Tokyo project was visible. Checked the necessary columns, RLS flags and prior ledger before applying additive migration 20261219211704_client_fee_balances (8a3a34f). Applied to lxrairlqtdyfdoasuytw after disposable replay. Verified all 95 ordered versions, exact live function body, STABLE, SECURITY INVOKER, empty search path, authenticated execute and anonymous denial. Regenerated Supabase types. No customer records were changed.
- 1e87c24 adds client-fees.functions.ts and ClientFees to client and focused matter summaries. Balances cover every accessible invoice in scope by currency, including client-only invoices for client summaries. A matter-linked invoice follows the matter’s client. Draft, paid and void records are excluded. Due today is not overdue. Only open currencies are shown. Numeric totals cross the wire as decimal strings. Query keys include user, role, scope and schedule date. Billing changes invalidate fee queries. Profile detail lists remain paged.
- b6a2493 adds tests/database/restore-drill.sh and strict intended revision checks in scripts/recovery. 6458978 includes the rehearsal in CI. The local drill restored a cold cluster and synthetic files to separate paths, then detected byte corruption, catalog version drift and an unexpected older current revision. Use --require-current with an independently authenticated manifest and catalog for real verification. See docs/operations/BACKUP-AND-RESTORE.md.
- Locally verified 623 tests in 133 files, production build, TypeScript, lint with eight existing Fast Refresh warnings, 11 recovery tests, the paired synthetic rehearsal and PostgreSQL replay with 47 SECURITY DEFINER checks. Database fixtures covered 201 issued invoices, mixed currencies, partial payments, client-only fees, due-date boundaries, restricted matters, anonymous privilege denial, unrelated firms and suspended membership. GitHub reported no workflow runs or combined status entries for 6458978. No hosted application deployment or real backup restoration occurred.
- Next priorities include hosted fee checks across actual role changes, profiling large ledgers, testing midnight rollover, complete related register paging and a provider recovery drill with independently stored encrypted backups. Continue with synthetic data pending residency approval.

## 28. Register access and schedule-day rollover

Started from 0289b4c. Only the Tokyo project was visible. The live ledger showed 95 migrations through 20261219211704. No GitHub runs or combined statuses were returned for the starting commit.

- 97e1774 adds server-filtered name and role lookup with 50-row pages in People. Updates and deletes include matter ID alongside firm and person IDs. The contact-column fallback retains constraints and pagination. Synthetic PostgreSQL tests cover 205 people, equal timestamps, scoped updates and restricted visibility.
- c6ef526 refreshes fee queries and billing dates at the next midnight in the selected schedule zone and resynchronizes on browser resume. Tests cover Sydney daylight-saving transitions in both directions and suspended tabs. Open drafts retain their selected dates. The payment RPC still enforces its own Sydney date rule.
- 80d5cf1 pages 100 evidence items at a time. The register shows an exact matter-wide event count and uses the newest 50 handling events as a preview. For larger histories CustodyHistory requests individual exhibits in 50-row pages. Switching custody drafts clears fields and requests confirmation. The PostgreSQL test checks 501 equal-time events for one exhibit, an older receipt for a second and loss of access to both. Evidence search and type filters still apply only to the current page.
- caa9975 adds 100-row disclosure pages with all, outstanding, overdue and received views. Due today stays out of overdue results. Register totals use scoped exact counts and may shift during concurrent writes. The profile fixture covers 102 requests including part-received and due-today cases.
- Verified 634 tests across 137 files, production build, TypeScript and lint (zero errors, eight existing Fast Refresh warnings). Replayed 95 migrations and 47 security function checks. Migration history preserved all 95 files. The paired cold restore and 11 recovery tests passed. GitHub returned no hosted runs or combined statuses for caa9975. No database changes or public deployment.
- Next priorities include cross-page evidence filtering, complete document choices for linking, concurrent update checks and hosted browser tests after revocation. Test regional payment-date policy differences before changing the server rule. Independent encrypted backups, provider recovery and trusted quarantine remain release work.

## 23. Matter brief assembly

- Scope is a temporary working PDF assembled in the browser. Use the existing audited document links and version hashes. No shared draft, storage writes or transmission to counsel. Connected Tokyo ledger remains at 95 through 20261219211704. No separate staging project appeared.
- db6aea1 adds BriefBuilder to ClientMatterWorkspace and brief.functions, brief and brief-pdf helpers. The server checks role, firm, matter and client on list and revalidation. The browser verifies downloaded bytes and rechecks versions and matter title before saving. Page selection, cover, clickable index and folios are explained in [the guide](BRIEF-BUILDER.md).
- 16e287b adds brief-plan and UI tests for local JSON resume, version review, ordering and access loss. 12c29b9 is the final tested source and guide revision including typed selectors, roadmap and SECURITY-REVIEW.md. GitHub returned no workflow runs or combined statuses for that revision.
- 654 tests passed across 139 files. Production build, TypeScript and lint passed with eight existing Fast Refresh warnings. Inspected a rendered six-page synthetic sample across four orientations. Local replay passed 95 migrations and 47 security function checks, cold restore and 11 recovery tests. No migration or deployment. No hosted browser or live file validation.
- Next verify mid-build revocation and changed-source resume in isolated staging. Address parser resource limits, multilingual coverage and export controls. Treat the plan and PDF as unencrypted confidential exports. Never use page extraction for redaction.

## 24. Receivables and statement preparation

- Extend the existing billing workspace with a separate open-invoice report independent of the invoice page. Keep the scope to accessible records and the outputs local. Tokyo remains the only connected project, with 95 migrations through 20261219211704.
- c4a076a adds the Receivables component to BillingWorkspace and receivables domain and server functions. Owners and solicitors can filter aged debt, export matching rows, print scoped client statements and prepare local reminder drafts. Reports reject incomplete or inconsistent responses and cover up to 1,000 candidate invoices.
- f08eeb4 is the final tested feature revision. MatterEvidence now searches via evidence.functions before pagination. RegisterDocument, useRegisterDocuments, register-documents.functions and register-search provide scoped document choices for evidence and disclosure. tests/database/profile-pages.mjs checks matching beyond 100 records, literal punctuation and revocation.
- Verified 684 tests in 143 files, production build, TypeScript and lint (eight existing Fast Refresh warnings, zero errors). Isolated replay passed 95 migrations and 47 security function checks. All migration files preserved. Cold restore and 11 recovery tests passed. GitHub returned no hosted runs or combined statuses for f08eeb4. No schema change or public deployment.
- [Workflow guide](COLLECTIONS-AND-REGISTERS.md), roadmap and root security review updated. Next test nested PostgREST count responses, quoted search terms, browser printing and mid-session loss of permissions in staging. Additional unblocked work includes large-ledger reporting design, concurrent edit handling and the brief parser isolation described in section 23.

## 25. Matter chronology

- Expand beyond the recent activity preview with a date-bounded register. Reuse existing matter-scoped communications for dated file notes. Only Tokyo is connected, ledger 95 through 20261219211704.
- aaaf62d adds MatterChronology to ClientMatterWorkspace plus chronology functions, domain helpers and regression tests. Users can review ten event streams, record internal file notes, select across filters and export after a fresh comparison. See [the workflow guide](MATTER-CHRONOLOGY.md).
- e03a7dc is the final tested feature revision. BriefBuilder now delegates parsing to brief.worker via brief-assembly. The production bundle smoke test in scripts/check-brief-worker.mjs uses Node worker threads and verified a four-page output, linked index and rejection of malformed input. GitHub reported no workflows or combined statuses for this revision.
- Verified 704 tests in 146 files, production build, TypeScript, lint with eight existing warnings, replay of 95 migrations and 47 security function checks, isolated restore and 11 recovery tests. Migration history unchanged. No database changes or public deployment.
- Next test hosted worker startup and cancellation, chronology revocation during export and scoped custody joins on staging. The report uses separate queries with a 500-row limit each. Continue with idempotent note writes, larger report support and decoded PDF memory controls. See SECURITY-REVIEW.md and the roadmap.

## 26. Practice review

- Build a cross-matter supervision view inside Tasks using existing RLS and atomic checklist creation. Keep official deadlines separate from internal follow-up times. No separate staging project detected.
- Tested feature revision 93ad363d6af8e58dd69cf5ab2a6dfcc4f8b784aa adds PracticeReview to TaskWorkspace plus practice-review domain logic, server function and tests. Existing task queue, overlap indicators and checklist RPC remain in use. [Workflow guide](PRACTICE-REVIEW.md) covers review categories, time windows, workload projections, task creation and handover CSV.
- Verified 718 tests in 148 files, production build, TypeScript and lint with eight existing warnings. Isolated replay passed 95 migrations and 47 security function checks, cold restore and 11 recovery tests. GitHub returned no hosted runs or combined statuses for the feature revision. Tokyo ledger unchanged at 95 through 20261219211704. No live writes or public deployment.
- Next verify hosted PostgREST joins and revocation, introduce idempotent batch retries, then support consistent paging beyond 1,000 records per source. Separate reads cannot guarantee a single snapshot or prevent simultaneous duplicate submissions. See SECURITY-REVIEW.md for remaining controls.

## 27. Time billing

- Connect reviewed time to draft invoice lines through a dedicated allocation register. Existing manual invoices cannot reliably identify their source entries. Label pre-existing work as unlinked and require explicit prior-billing review.
- Applied migration 20261219234341_time_invoice_links.sql to the connected Tokyo project after clean replay and concurrent allocation tests. Verified live function body, restricted grants, RLS and exact ordered parity of 96 versions. Regenerated Supabase types. No staging project was connected.
- 88cf807 adds the allocation table and draft_time_invoice RPC, generated types, definer allowlist and tests/database/time-billing.mjs. d519d1c connects BillingWorkspace to TimeBilling, time-billing domain and server functions with tests. Final feature revision ab63702af4824f29514fe5ba6c008d26b4e90e5e adds invoice-side source reconciliation. See [Time billing](TIME-BILLING.md) and the root security review.
- Passed 730 tests in 150 files, production build, TypeScript and lint (zero errors, eight existing warnings). Local PostgreSQL replay passed 96 migrations, 48 definer checks, concurrent draft protection, exact rounding, stale entry and currency rollback checks, restricted access and suspended/cross-firm rejection. Migration history preserved all 95 earlier files. Cold restore and 11 recovery tests passed. GitHub returned no hosted runs or combined statuses for the final feature revision.
- No public deployment or live invoice creation. Next validate the hosted review and invoice joins with synthetic accounts on isolated staging, define an audited void/correction workflow, and add reconciliation against historical manual invoices. Unlinked work is not proof that a fee is outstanding. The review is limited to 1,000 billable entries per period.

## 28. Prior charges and cost estimates

- Use existing invoice, line and allocation permissions to review historical charges and model tax-inclusive matter costs. Keep any proposed time removals local to the draft. Tokyo is still the only connected project with 96 migrations through 20261219234341.
- Feature revision 709b7b9106d993bcdc0fb1bf5c727044b80baf94 adds CostReview to ClientMatterWorkspace and TimeBilling, with cost-review server and domain modules and regression tests. Reuses the existing invoice and allocation tables and CSV protection. [Workflow guide](COST-REVIEW.md) covers historical line comparisons, reviewing an individual proposed charge, temporary estimate scenarios and the forecast CSV.
- Verified 748 tests in 152 files, production build, TypeScript and lint with eight existing warnings. Isolated database replay passed 96 migrations and 48 definer checks. All 96 migration files preserved. Cold restore and 11 recovery tests passed. GitHub returned no hosted runs or combined statuses for the feature revision. No database changes or public deployment.
- Next validate hosted joins during revocation, introduce reviewed estimate versions and controlled historical allocation corrections. The comparison cannot identify every prior fee. It covers up to 1,000 non-void matter invoices, excludes client-only invoices and does not change prior billing.

## 29. Estimate revisions and internal review

- Add protected matter and currency-specific estimate versions with a separate reviewer. A decision is internal only. Save from matter billing, excluding any unsaved time invoice.
- Applied migration 20261220001543_cost_revisions.sql to the connected Tokyo project after local replay. Verified the function body and grants, RLS and policy count, and regenerated types. No separate staging project connected.
- Tested feature commit afb8d4d6a65ec7799efdb7826acca8bf769bf2b2 includes database commit 25d3486. See src/components/legalos/cost-revisions.tsx, billing-workspace.tsx, cost-review.tsx, src/lib/legalos/cost-revisions*, generated database types and tests/database. [Operator guide](COST-REVIEW.md).
- All 765 tests in 154 files passed. Build and TypeScript passed. Lint reported eight existing Fast Refresh warnings and zero errors. Local database replay, 49 definer signatures, cold restore and 11 recovery tests passed. Preserved 96 earlier migrations and matched all 97 ledger versions. No workflow runs or statuses returned for the feature commit. No public deployment.
- Decisions require another authorised reviewer. An unchanged aggregate can mask invoice substitutions. No client consent, notification or billing enforcement is implied.
- Next priorities are hosted synthetic revocation and simultaneous decision tests, server pagination beyond 1,000 pending records, reviewer reminders and separately versioned client consent evidence.

## 30. Pending estimate triage

- Feature commit bc701bef5e3d0ba9a0002c02ef74dab0ed7ff488 changes cost-revisions.tsx, cost-revisions.functions.ts and their tests. See COST-REVIEW.md, DEVELOPMENT-ROADMAP.md and SECURITY-REVIEW.md. Pending submissions now use server pages of ten with age, currency and author filters. Summaries expose projected overruns.
- 772 tests passed across 154 files, including mocked large offsets, partial responses and invalid filters. Build and TypeScript passed. Lint had zero errors and eight existing warnings. GitHub returned no runs or statuses on the starting commit.
- Verified the single connected Tokyo project, 97 migrations through 20261220001543 and the estimate read policy with RLS enabled. No migration, client data testing or public deployment. Hosted staging remains unavailable.
- Next, exercise concurrent reviews and access loss in staging, replace offsets with cursors for changing queues, page individual histories beyond 1,000 versions and separate client consent evidence from internal approval.

## 31. Clarity-first small-firm product direction

- Product owner confirmed the initial target: Australian law firms with 1–3 practising lawyers. The defining priorities are organisation, efficiency, complete essential practice functionality and, above all, clarity and ease of use.
- Updated docs/PRODUCT-BLUEPRINT.md to make this the product definition and add concrete clarity/ease-of-use requirements. The master vision was deliberately left unchanged.
- Updated docs/DEVELOPMENT-ROADMAP.md with a dedicated everyday-usability and connected-workflows workstream and reordered immediate priorities around usability, end-to-end workflows, document integrity, staging and integrations.
- Added docs/PRODUCT-USABILITY-REVIEW.md as a source-level first pass. It records what is already implemented and identifies navigation, dashboard density and cross-module workflows for actual browser/user validation. It is not represented as a completed user study.
- Changed primary navigation labels and matching page headings to **Clients & enquiries**, **Tasks** and **Billing**. These describe the existing CRM, task and full billing workspaces more clearly; routes and functionality are unchanged. Added a regression test for the navigation labels.
- Updated root README product description and documentation index.
- Repository commits: be9bb50ba9102e8bdbddf4fdf3f08c89bb05e394 (product direction, navigation labels and regression test), 3ec77455823662cb055b6b8786e224f7ed160b82 (agent rules and handover), and b2f8565d77fbe031090e6f523b1dffb8ab3c788e (page-heading alignment). GitHub Actions run 50588482146 for the first commit completed successfully: automated tests, lint, production build, TypeScript check, isolated PostgreSQL migration replay and RLS/access tests all passed. Runs for subsequent documentation/page-heading commits were still pending/in progress at the time of this update. No local runtime or connected browser session was available, so there was no manual visual walkthrough.
- No Supabase schema, migration, Auth, Storage or live data changes were made. The master vision and migration history were untouched.
- The tracked .env file was checked at the variable-name level: it contains Supabase project ID, URL and publishable-key configuration entries, not a variable explicitly named as a service-role or private provider key. Values were not reproduced in chat. Keep all private credentials out of Git; review the actual deployment/client configuration before treating the project as production-safe.

### Next priorities
1. Inspect the authenticated application in a real browser at desktop and mobile sizes; source inspection alone cannot validate layout, hierarchy or interaction quality.
2. Test the Today dashboard with a lawyer. Identify duplicated alerts, unnecessary density and the most important daily actions before redesigning it.
3. Review the shared sidebar/header and standardise page headings, primary actions, filters, tables, empty states, loading and error feedback.
4. Trace enquiry → client → matter → task/date → document → time → invoice/payment with synthetic firm data and remove avoidable repetition.
5. Complete the Document Centre security/integrity, staging, residency and backup/restore gates before real client-data use.
6. See section 32 for the latest dashboard/Quick Add changes and CI result; continue with authenticated browser review before claiming usability validation.
## 32. Today dashboard and Quick Add clarity work — 20 December 2026

### Product and application changes

- Reworked Today dashboard data so urgent-enquiry totals are exact even though only five records are fetched for preview. Upcoming scheduled-date totals are exact and independent of the eight-item agenda preview; `getFirmEvents` now supports an optional status filter, used here to count scheduled dates only.
- The Today greeting now follows the selected workspace timezone, with a safe local-time fallback if the saved timezone is invalid.
- Dashboard query failures no longer appear as zero urgent enquiries, zero upcoming dates or no unresolved past dates. The page shows an unavailable/check-again message instead.
- Added responsive Today layouts for tablet and mobile widths, clearer metric labels, readable supporting text and a more useful small-screen agenda layout. Past scheduled events are labelled as dates, not all as court dates, because the event model also includes filing and disclosure deadlines.
- Corrected the billing summary used by Today. It now calls the ethical-wall-aware `get_firm_billing_summary_by_currency` RPC, displays fee balances separately by currency, and sums invoice counts only. It never adds unlike currencies into one amount. If the currency-aware RPC is unavailable, the legacy aggregate amounts are hidden and the user is told why; only safe invoice counts are retained. This uses existing deployed migrations and makes no database changes.
- Reused `formatBillingAmount` for consistent currency-code formatting.
- Added a Quick Add **Enquiry** workflow. It records an enquiry only, assigns it to the current user and uses the configured practice-area/default pipeline. It checks email/phone for possible matching clients or open enquiries, shows an explicit error if that check fails, and waits for the check to finish before allowing save. It does not create a client/matter or perform an automated conflict check; conflict status remains **Not started** and must be completed separately.
- Renamed the Quick Add date action to **Date or deadline** and hides the court/location field for filing and disclosure deadlines.
- Replaced the Quick Add tablist semantics with a labelled group of pressed buttons, and wrapped the mode choices at narrow widths so users do not have to horizontally scroll to discover an action.
- Added regression coverage for exact dashboard counts, timezone greetings, error states, responsive layout, currency separation, Quick Add enquiry capture, duplicate-check handling and accessible mode controls.
- Added `docs/SMALL-FIRM-USABILITY-TEST.md`, a synthetic-data usability script covering the start-of-day review, enquiry capture/conversion, matter creation, document filing, dates/deadlines, tasks, time, draft billing and return-to-matter orientation. The script has not yet been run with a lawyer.
- Updated the current Supabase migration snapshots in README, Development Status, Architecture and Roadmap to the latest recorded 97-version match (verified 20 December 2026). The reported region remains `ap-northeast-1`, not Australia.

### Verification and limitations

- GitHub Actions run 50590520048 passed: 154 test files, 781 tests, TypeScript check, production build, lint with 0 errors and 8 warnings, plus isolated PostgreSQL migration replay and RLS/access tests.
- GitHub Actions run 50590603347 passed after the dashboard terminology changes: 154 test files, 781 tests, TypeScript check, production build, and isolated PostgreSQL migration/RLS tests.
- GitHub Actions run 50590656635 for application-code commit `52144b75773b8970cf79be0c58cc681ded2dc7cc` passed: 154 test files, 781 tests, TypeScript check, production build, lint with 0 errors and 8 Fast Refresh warnings, plus isolated PostgreSQL migration replay and RLS/access tests. The warnings are in existing unrelated component files; none of the modified dashboard or Quick Add files are listed among them.
- GitHub Actions run 50590858501 for the usability-test documentation commit `e61f7ceb3a7a0c3f56f18356c3b659a624dcc3a1` also passed. The later documentation/handover commit `518c58088a1dc6662c4bf43a9ad06369a88e3cc5` has run 50590952183 queued at the time of this update; application code has not changed since the verified commit above.
- No local runtime or authenticated browser session was available in this continuation. No manual visual walkthrough or lawyer usability session was performed. Source review and automated tests do not establish that the dashboard is visually clear or easy to use.
- No Supabase migration, Auth, Storage, project setting or live data change was made. No production data was used.
- The dashboard's currency summary uses the existing currency-aware RPC, which includes owner/solicitor checks and matter ethical-wall filtering. No new access boundary or financial aggregation was introduced.

### Next actions

1. Verify GitHub Actions run 50590952183 for the latest documentation/handover commit; the application-code commit has already passed full CI.
2. Open the authenticated application in a connected browser at desktop, tablet and mobile sizes; inspect Today and Quick Add in the rendered UI.
3. Run the new small-firm usability script with a representative lawyer using synthetic data only. Record time, confusion, wrong turns and duplicate entry; do not coach the participant through tasks.
4. Fix the three highest-impact observed usability problems and repeat the same tasks.
5. Continue the Document Centre security/integrity, staging, residency, backup/restore and adversarial ethical-wall work before any real client-data use.


## 33. Visual design system and Today dashboard design pass — 20 December 2026

### Design direction and implementation

- Established `docs/DESIGN-SYSTEM.md` as the visual reference for the product: warm neutral surfaces, Forest as the default brand accent, editorial serif headings, readable sans-serif body text, monospaced dates/counts, restrained elevation and semantic status colours.
- Changed the default theme accent to Forest for new/default preferences in the shared workspace and personal appearance settings. Added explicit Terracotta light/dark selectors so existing accounts with a saved Terracotta preference retain it. Slate and Ocean choices remain available.
- Refined the shared application shell: calmer sidebar surface, clearer active navigation marker, improved navigation sizing, visible global-search field, more consistent page gutters and heading hierarchy.
- Reworked the Today dashboard styling around native OKLCH design tokens. The previous Today CSS used legacy `hsl(var(--token))` wrappers around OKLCH variables; those declarations are invalid CSS and can be discarded by the browser. A follow-up audit found 414 such wrappers across the stylesheet, including alpha variants. Migrated them to native variables and `color-mix()`, added explicit light/dark `--ring`, warning and destructive tokens, and improved the daily greeting, attention cards, metrics, schedule, task/enquiry rows and supporting panels.
- Increased key Today supporting text to 11–12px or above, improved focus visibility and hover states, and respected `prefers-reduced-motion`. Existing dashboard query logic, exact counts, billing access checks, per-currency totals and responsive breakpoints were preserved.
- Added regression tests for native token use, readable supporting text, semantic light/dark tokens, Forest defaults and preservation of existing Terracotta preferences.
- Added `docs/DESIGN-SYSTEM.md` and indexed it in `docs/README.md`. Updated the usability roadmap to distinguish implemented source-level styling from the still-open visual walkthrough and lawyer validation.

### Verification and limitations

- The prior dashboard/Quick Add application-code commit `52144b75773b8970cf79be0c58cc681ded2dc7cc` passed run [50590656635](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50590656635): 154 test files, 781 tests, TypeScript, production build, lint (0 errors; 8 existing warnings) and isolated PostgreSQL migration/RLS tests.
- New visual-system regression tests are committed. Final application/design code commit: `aa363e1b49e875726b2247604b6e0cb7a1e8ed86`. GitHub Actions run [50592488196](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50592488196) passed: 154 test files and 787 tests; lint with 0 errors and 8 existing Fast Refresh warnings; production build; TypeScript check; and isolated PostgreSQL replay of all 97 migrations plus 49 SECURITY DEFINER/API-grant/search-path checks and the broader RLS/access/restore suite. The final handover-only commit will trigger another CI run; verify that exact commit before closing the session.
- Attempted to connect the authenticated browser for a rendered review, but the browser connection requires the originating browser context and was unavailable in this session. No live screenshot review, computed-colour contrast audit or lawyer usability session was performed. Do not claim visual or accessibility validation is complete.
- No Supabase migration, schema, Auth, Storage, project setting or live data changes were made. No production or real-client data was used.

### Next priorities

1. Verify CI for the exact final commit, including the new visual-system tests, typecheck, build, lint and PostgreSQL/RLS checks.
2. Inspect the authenticated Today page in a connected browser at desktop, tablet and mobile widths; review light/dark mode and all accent choices.
3. Measure rendered WCAG contrast, especially muted text, warning surfaces, focus indicators and navigation states. Source tokens are not a substitute for computed-colour checks.
4. Apply the documented visual language to Matters, Clients & enquiries, Calendar, Tasks, Documents and Billing without changing their domain workflows or access boundaries.
5. Run `docs/SMALL-FIRM-USABILITY-TEST.md` with a representative lawyer using synthetic data only, then fix the highest-impact observed friction.
6. Continue the Document Centre security/integrity, staging, Australian data-residency and backup/restore gates before any real client-data use.


## 34. Shared workspace design consistency pass — 20 December 2026

### Implemented

- Extended `PageHeading` with an optional domain eyebrow and applied clear section labels to Today, Matters, Clients & enquiries, Calendar, Tasks, Document centre and Billing. Page titles, supporting context and action groups now share a consistent hierarchy.
- Refined the shared `Status` primitive. Critical states such as overdue, rejected, declined, failed, conflict, blocked and expired now use a destructive treatment; pending/awaiting/review states use warning; active/in-progress/paid/received/completed/approved/resolved states use success; other states remain neutral.
- Applied the shared visual system to record tables, status chips, search/filter controls, empty states, dialogs, buttons and cards. Increased table text and metadata sizes, softened card elevation, improved form focus treatment, and made page heading actions wrap cleanly on narrower viewports.
- Refined the utility header, breadcrumb, global search, sidebar active states and responsive header spacing. Global search results now have a bounded scrollable palette, stronger record/context hierarchy and a mobile-safe anchor to the header.
- Completed a further Today-specific readability pass: increased metric labels, supporting text, panel headings, agenda/task/enquiry details and empty-state copy to more legible sizes; strengthened the welcome area with a restrained Forest accent and preserved the responsive one-column/tablet layouts.
- Researched current official Clio and Smokeball guidance. Applied the priority-led Today pattern by adding an actionable task-priority card that reports overdue and due-today tasks, alongside urgent enquiries and unresolved past dates. The empty state now reads as a clear reassurance rather than a zero-count string.
- Made the due-today count timezone-correct: `getFirmDashboard` accepts the selected schedule zone, uses the shared `getTaskCountWindow` helper and includes the zone in the Today-specific query key to prevent cache collisions with the notification dashboard. The server-side fallback remains Australia/Sydney for callers that do not supply a zone.
- Hardened semantic status matching with whole-word classification so values such as “Inactive” and “Unpaid” cannot accidentally inherit the positive treatment for “Active” or “Paid”; added regression cases for both.
- Extended the shared heading eyebrow to Communications, Court list, Settings, client profiles and sample/preview pages, so the hierarchy is consistent beyond the seven core modules.
- Tightened status semantics for conflict checks: an unstarted or uncleared check remains a warning, a flagged/found/identified potential conflict is destructive, and passed/clear checks are positive. Added explicit tests for these distinctions and for correct singular/plural task-priority copy.
- Added `src/components/legalos/primitives.test.tsx` to verify page heading context/actions, semantic status classifications, exact-word matching, readable/responsive Today dashboard typography and global-search result presentation.
- Updated `docs/DESIGN-SYSTEM.md` and the development roadmap to capture the expanded shared component scope.

### Validation status

- This pass is source-level implementation only. The authenticated browser session is still unavailable in this conversation; there has been no rendered UI review, computed-colour contrast measurement or user test. Continue to treat these as open acceptance gates.
- No domain workflow, server function, permission boundary, database migration or production data was intentionally changed in this pass.
- Application code commit `a96b55a94b929b3a8b92887737c5a8d34d41eadf` passed run [50594688775](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50594688775): 155 test files, 801 tests, lint (0 errors; 8 existing warnings), production build, TypeScript, and PostgreSQL replay of 97 migrations plus 49 SECURITY DEFINER/API-grant/search-path checks, RLS/access, and restore drills. The later secondary-page heading changes also passed run [50594796635](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50594796635) with the same 155/801 application checks and PostgreSQL access suite. Final application/design code commit `668a8dccb3ac26049e8dafd71fa1d938e6aa43f4` passed run [50594898266](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50594898266): 155 test files and 805 tests; lint with 0 errors and 8 existing Fast Refresh warnings; production build; TypeScript check; and PostgreSQL migration/access tests. The database job replayed 97 migrations, checked 49 SECURITY DEFINER/API-grant/search-path signatures, and passed the RLS/access, restore and domain-specific concurrency/revocation checks. The subsequent documentation-only update is tracked by a separate CI run; the code verification above covers the complete application changes. An intermediate run exposed one stale source-level assertion after the task-priority summary wording changed; the assertion was corrected to match the final rendered expression. The final full CI run must include that correction and the new search-palette assertions.

### Next design work

1. Check the CI run for the exact latest commit, including the priority-card tests.
2. Visually inspect every primary page at desktop, tablet and mobile sizes, in light and dark mode.
3. Refine the specific Today dashboard layout after reviewing it in a real authenticated session.
4. Review table density, empty states, filter discoverability, forms, detail panels and modal behaviour page by page.
5. Conduct a contrast audit against WCAG 2.2 AA and test keyboard-only navigation and reduced-motion preferences.

## 35. Matter, task, document and billing design continuation — 20 December 2026

### Implemented

- Reworked the focused matter summary into a record-identity header with a semantic status chip and compact operational metadata. Court, bail and legal-aid information remains in the case snapshot rather than being repeated in the summary.
- Clarified loaded task counts on the matter summary: partial task sets are explicitly labelled “Loaded records only”; complete sets say “All recorded tasks”.
- Made task date buckets mutually exclusive across the dashboard summary, task filters and local count calculations. Overdue tasks are before the current instant; “Due today” includes only unfinished tasks still due later in the selected local day; “Due in 7 days” begins at the next local midnight and ends at the same rolling seven-day boundary used by the server query. This removes double-counting and aligns the client and server summaries.
- Changed overdue calendar deadlines to the destructive semantic treatment rather than the normal Forest brand colour, and raised calendar/task supporting text to more readable sizes.
- Improved Document Centre readability across folder navigation, filters, table headers/rows, record names, pagination, context summaries and storage-readiness guidance. Compact density remains compact without shrinking important document names and file metadata to 7px.
- Improved Billing readability across metric labels, invoice/payment tables, filters and detail context. Overdue balances now use the destructive semantic colour. Multi-currency metric values can wrap on narrow screens rather than being clipped.
- Added regression coverage for matter summary hierarchy, partial task count disclosure, overdue calendar treatment, task/calendar text size, document density, billing semantics and multi-currency wrapping. Added task-date tests covering Sydney local-day boundaries and daylight-saving transitions.

### Validation status

- Application code commit `fe618c7eea7aa8327001deb6ea28ab1ff7b3e671` passed GitHub Actions run [50596338382](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50596338382): 156 test files, 812 tests; lint with 0 errors and 8 existing Fast Refresh warnings; production build; TypeScript check; and PostgreSQL migration/access tests.
- The isolated database job replayed 97 migrations, passed 49 SECURITY DEFINER/API-grant/search-path checks, and passed restore, RLS/access, concurrency, revocation, billing, document, task and other domain-specific checks. This is an isolated CI replay, not a live Supabase project inspection or production deployment.
- No database migrations, production data, storage configuration or permissions were changed in this design pass. The task date-bucket query semantics were updated in the existing server function; task CRUD and access boundaries were not changed.
- The authenticated browser context remains unavailable. There has been no rendered browser walkthrough, computed-colour contrast measurement or lawyer usability test. The source-level styles are not yet visually accepted.

### Next design work

1. Connect an authenticated browser session and inspect Today, Matters, Calendar, Tasks, Documents and Billing at desktop, tablet and mobile widths.
2. Review light and dark themes, including the storage-readiness warning, overdue states and long multi-currency amounts.
3. Run a WCAG 2.2 AA contrast audit and keyboard-only/reduced-motion review.
4. Run the small-firm usability script with a lawyer using synthetic data; record friction before further broad CSS changes.
5. Only after visual review, consolidate the accumulated stylesheet overrides into maintainable module-level styles.

## 36. Today dashboard visual refinement — 20 December 2026

### Implemented

- Used the user's current dark-mode Today screenshot as the visual reference and inspected the existing Today component, shared primitives, stylesheet, design-system guidance and current roadmap before editing.
- Refined the existing daily briefing rather than adding a parallel dashboard: the greeting is now a more distinctive accent-led surface, priority actions have clearer scale and hover affordance, and the five practice metrics have stronger numeric hierarchy with semantic top rules (destructive for warning metrics).
- Reduced the visual weight of the empty schedule state by aligning its icon and explanatory copy as a compact horizontal message, while retaining distinct empty states for the task and enquiry queues.
- Improved the main/supporting column proportions, card surfaces and spacing. At tablet widths the supporting panels move below the primary work queue; at mobile widths priority actions and supporting panels stack cleanly.
- Preserved the existing Today data queries, counts, timezone behaviour, permissions, links and error handling. No domain or database behaviour was changed.
- Added source-level visual regression assertions in `src/components/legalos/primitives.test.tsx` and documented the visual direction in `docs/DESIGN-SYSTEM.md`.

### Validation and limitations

- Application/style changes are in `src/styles.css`; regression coverage is in `src/components/legalos/primitives.test.tsx`.
- The final design/documentation commit is being validated by GitHub Actions. Record the exact final run and result after it completes; do not treat the cancelled intermediate run as a pass.
- The Lovable screenshot informed the design, but no authenticated browser walkthrough, rendered responsive comparison, computed-colour WCAG contrast audit or lawyer usability test has been completed. This remains a source-level design refinement, not visually accepted.
- No Supabase schema, migrations, project settings, storage, permissions or live data were changed.

### Next priorities

1. Review the updated Today page in the authenticated Lovable preview at desktop, tablet and mobile widths; compare light and dark themes.
2. Measure rendered WCAG 2.2 AA contrast for muted text, accent surfaces, warning states, focus rings and borders.
3. Apply the same visual hierarchy selectively to Clients & enquiries, Matters, Calendar and Tasks after route-by-route visual inspection.
4. Test the Today dashboard with a lawyer using synthetic data and record observed friction.
5. Keep Document Centre security/integrity, Australian data-residency and backup/restore gates ahead of real-client-data use.

## 37. LegalOS 2027 visual-system implementation — 20 December 2026

### Implemented

- Confirmed that main is the connected Lovable branch; the repository instructions state that commits to the connected branch sync into the Lovable project.
- Implemented the first 2027 visual-system pass in src/styles.css: refined light and dark Forest palettes, a 236px expanded sidebar, sticky 60px utility bar, tighter page-heading hierarchy, modern sans-serif typography, flatter Today surfaces, more restrained metrics and consistent panel/table typography.
- Replaced the former serif display token with the existing DM Sans family for a unified productivity-software interface. Kept IBM Plex Mono available for identifiers and tabular data.
- Preserved the existing accent preference system, including Forest, Slate, Ocean and Terracotta. The new default palette does not remove the existing theme, density, high-contrast or reduced-motion preference mechanisms.
- Refined shared buttons, inputs, text areas, select triggers and badges to use consistent compact sizing, restrained radii, flat surfaces and clearer focus rings.
- Added source-level regression assertions in src/components/legalos/primitives.test.tsx for the theme tokens, workspace geometry, typography, button treatment and form controls.
- Updated docs/DESIGN-SYSTEM.md to make the current 2027 direction explicit and supersede the earlier editorial-serif direction.

### Files changed

- src/styles.css
- src/components/ui/button.tsx
- src/components/ui/input.tsx
- src/components/ui/textarea.tsx
- src/components/ui/select.tsx
- src/components/ui/badge.tsx
- src/components/legalos/primitives.test.tsx
- docs/DESIGN-SYSTEM.md

### Validation

- Code commit: 3efe3e989a24c5493c04f5381fce56a6e44d0fbc.
- GitHub Actions run [50602064481](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50602064481) completed successfully for that exact code commit.
- Automated tests: **156 test files, 818 tests passed**.
- Lint: **0 errors, 8 existing React Fast Refresh warnings**.
- Production build: passed.
- TypeScript check: passed.
- PostgreSQL migration replay, restore verifier and RLS/access test job: passed in the isolated CI environment.
- No Supabase migrations, live database data, Auth settings, Storage settings, permissions or production configuration were changed.
- The design-system documentation update is commit 3b45cb1de0eb98b47c654e46b6ae29198b206a4e; this handover update is the final documentation step for this session.

### Not yet validated

- The changes are source- and CI-verified, but I could not attach to an authenticated browser session to inspect the rendered Lovable preview. The user can inspect the synced preview directly.
- No rendered screenshot comparison at desktop/tablet/mobile sizes, computed-colour WCAG audit, keyboard-only review or lawyer usability test has been completed.
- The accumulated historical CSS overrides have deliberately not been consolidated before the new direction is visually reviewed. Do not treat this pass as final visual acceptance.

### Next priorities

1. Review the updated Lovable preview in dark mode and light mode at desktop width, then inspect tablet and mobile layouts.
2. Note any visual issues on Today first: sidebar balance, heading scale, welcome/priorities block, five metrics, agenda/task density and right-hand support panels.
3. Check whether the new sans-serif hierarchy feels right across Matters, Clients & enquiries, Calendar, Tasks, Documents and Billing; refine the shared system rather than creating separate page styles.
4. Measure rendered WCAG 2.2 AA contrast for muted text, semantic warnings, focus rings and control boundaries across all accent choices.
5. After visual acceptance, consolidate the accumulated stylesheet overrides into maintainable shared/module sections.
6. Continue the small-firm usability test with synthetic data; keep Australian data residency, document integrity and backup/restore as release gates before real-client use.


## 38. Awareness Engine and temporal foundation — 21 December 2026

> Historical snapshot of the initial temporal foundation. The persistent requirement layer, Matter Preparation UI and Today awareness queue were added in Section 39; that section is the current status.

### Repository inspection

- Inspected the latest `main` branch, continuation playbook, agent rules, product blueprint, roadmap, architecture, current handover, task workflows, task templates, court events, disclosure/evidence registers and the existing Matter Preparation workspace.
- Confirmed that LegalOS already has task deadlines, court-event records, disclosure/evidence registers, task templates and a Matter Preparation panel. These are existing foundations and were extended rather than duplicated.
- Confirmed that the current application does not yet have a persistent, general-purpose matter requirement entity, a requirement event engine or AI-driven matter awareness.

### Implemented

- Added `src/lib/legalos/temporal-awareness.ts`, a deterministic, dependency-free evaluator that separates applicability, activation, progress and timing.
- The evaluator distinguishes unassessed, not applicable, not triggered, completed, dismissed, timing-data review, overdue, follow-up, review due, upcoming, in-progress, waiting and not-due states.
- Explicitly separated expected response dates from actual due dates. A passed expected response date alone does not become overdue; an explicit follow-up date is required to create a follow-up prompt. Invalid timing data is surfaced for correction.
- Integrated the evaluator into the Matter Preparation snapshot so existing task deadlines are evaluated against the snapshot's `checkedAt` time, rather than the browser's current render time.
- Removed the fixed administrative readiness score that treated every unrecorded opening field as a failed check. The panel now presents recorded matter information neutrally and explains that unrecorded details are not automatically overdue or missing.
- Consolidated the matter-information display into one panel rather than introducing a duplicate section.
- Added unit and component regression tests for lifecycle states, passed expected dates, explicit follow-ups, review dates, upcoming deadlines, invalid dates, snapshot-time task evaluation and neutral treatment of unrecorded matter context.

### Documentation

- Added `docs/INTELLIGENT-AWARENESS-ENGINE.md` covering the product principles, information states, temporal semantics, provenance, Court Preparation Intelligence, architecture, user experience, delivery sequence and acceptance criteria.
- Added Phase 1.5 to `docs/DEVELOPMENT-ROADMAP.md` for deterministic Awareness Engine and temporal foundations, explicitly preserving Document Centre, security, data-residency and recovery release gates.
- Added the design document to `docs/README.md`.
- Added the Awareness Engine's current implementation boundary and planned architecture to `docs/ARCHITECTURE.md`.
- The master vision was not changed.

### Files changed

- `src/lib/legalos/temporal-awareness.ts` (new)
- `src/lib/legalos/temporal-awareness.test.ts` (new)
- `src/components/legalos/matter-preparation.tsx`
- `src/components/legalos/matter-preparation.test.tsx`
- `src/lib/legalos/matter-preparation.test.ts`
- `docs/INTELLIGENT-AWARENESS-ENGINE.md` (new)
- `docs/README.md`
- `docs/DEVELOPMENT-ROADMAP.md`
- `docs/ARCHITECTURE.md`
- This handover update.

### Verification

- Application and architecture/documentation commit before this handover refresh: `f0bd6a48eb85e9ddd1b53df2e19fcf44ed35326c`.
- GitHub Actions [run 50731602924](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50731602924) passed for the code commit `e976bc5e8f3ef03b4a2cf31bcfdef3ef9a9d65a2`; the subsequent commit `0a10920dfe3c95877df9bbb1057c32624263943b` changes documentation only.
- Automated tests: **158 test files, 846 tests passed**.
- Lint: **0 errors, 9 warnings** (React Fast Refresh warnings).
- Production build: passed.
- TypeScript check: passed.
- PostgreSQL migration replay, isolated RLS/access tests and offline restore verification: passed. No database migration was added by this work.
- An earlier CI attempt caught a stale source-level test that still asserted the removed readiness panel. The test was updated to assert the new neutral behaviour; no tests were disabled. The later full CI run passed.
- No local authenticated browser walkthrough or lawyer usability session was performed. No live Supabase schema, Auth, Storage, project setting or data was changed or re-verified in this session.

### Current implementation boundary

The temporal evaluator, persistent matter requirement records, authenticated server functions, Matter Preparation requirement UI and first firm-wide Today awareness queue are implemented and covered by CI. This is a meaningful vertical slice, not a completed Awareness Engine.

Not yet implemented:
- Versioned firm-owned appearance template definitions, trusted template application and non-destructive version reconciliation.
- Event-triggered requirement activation and reassessment when court dates/orders, tasks, documents or communications change.
- Automatic document/email matching and extracted-information confirmation workflows.
- Scheduled follow-up and review processing/notifications.
- AI-based extraction, matching or completion suggestions.
- Reopen history presentation beyond the existing append-only snapshots and richer lawyer-confirmation UX.

### Next priorities

1. Design the persistent requirement schema and lifecycle against the actual current database, including firm scope, matter ethical walls, restrictive RLS policies, write serialization, source links, audit history and indexes. Do not create a parallel task/document system.
2. Implement server-side requirement creation, applicability, activation, progress, waiting, resolution and lawyer confirmation workflows using forward-only migrations.
3. Connect requirements to existing tasks, court events, disclosure, evidence, documents and communications without duplicate records.
4. Add event-driven reassessment for court-date/order changes, document receipt, communications, task completion and matter-stage changes.
5. Build appearance-specific Court Preparation Intelligence with clearly distinguished court/procedural, firm workflow, lawyer-created and AI-suggested origins.
6. Surface deduplicated, correctly timed issues in Today and the matter workspace; distinguish urgent, follow-up, review, upcoming and monitoring states.
7. Continue Phase 1 release gates: Document Centre quarantine/integrity, adversarial ethical-wall tests, staging, Australian data residency and database-plus-object backup/restore before any real client-data use.

## 39. Persistent Awareness Engine requirement layer — 21 December 2026

### Repository inspection and design decisions

- Re-read the continuation playbook, agent rules, current handover, roadmap, product blueprint, architecture, Awareness Engine specification and latest main.
- Inspected existing matter/task/event/document/communication/disclosure/evidence schemas, ethical-wall policies, matter-write serialization trigger, audit trigger, disposable PostgreSQL migration harness and CI history guard.
- Reused the existing matter, task, event, document, communication, disclosure and evidence records. No duplicate task/document/correspondence tables were introduced.
- Chose a matter-scoped requirement record with independent origin, applicability, activation, progress and timing fields. New rows default to unassessed, not_triggered, not_started so creating a matter or a requirement does not create immediate missing-information alerts.
- Kept expected response, actual due, explicit follow-up and review instants separate. Only an explicit due/follow-up/review time can cause the temporal evaluator to request attention.
- Added typed source links with same-firm/same-matter validation and a short provenance label; document and communication bodies are not copied. Source identity is immutable, but an authorised user can soft-detach an incorrect link; detachment is retained in history.
- Added append-only lifecycle/source history snapshots that include requirement context and resolution notes but never copy document or communication bodies. Source links retain per-field timing provenance, optional validated IANA timezone context, and explicit link/detach events. Existing generic audit logging remains in place.
- Kept the requirement matter identity immutable, validated assignees against active firm membership, and reused the established matter-row locking trigger to serialize writes against ethical-wall changes.
- Template-key uniqueness constraints are present for future per-matter/per-appearance generation. Template definitions, trusted application and reconciliation are not implemented yet.

### Implemented

- Added forward-only migrations `20261221133000_matter_requirement_lifecycle.sql`, `20261221140000_matter_requirement_provenance_and_source_detachment.sql`, `20261221150000_enforce_requirement_origin_provenance.sql`, `20261221160000_allow_lawyer_timing_provenance_updates.sql` and `20261221170000_audit_requirement_resolution_notes.sql`:
  - `matter_requirements`
  - `matter_requirement_sources`
  - `matter_requirement_history`
  - typed source validation and immutable provenance links
  - lifecycle validation and resolution timestamps
  - restricted history-writing trigger
  - firm/matter RLS and ethical-wall enforcement
  - matter-write serialization and query indexes
  - per-field timing provenance and validated IANA time-zone context
  - immutable source identity with audited soft-detachment/relinking
  - authenticated-origin restriction: ordinary users can create lawyer-origin requirements only; court/procedural/template/AI origins and template identity are reserved for trusted generators
  - timing-source values remain lawyer-recorded provenance labels; LegalOS does not claim to independently verify that a recorded date came from a court order or procedural rule
- Added `tests/database/requirements.mjs` and wired it into `tests/database/verify.mjs`.
- Added `src/lib/legalos/requirements-utils.ts` with strict Zod input contracts and `src/lib/legalos/requirements.functions.ts` with authenticated server functions for scoped reads, create/update, source linking and soft-detachment.
- Added `src/components/legalos/matter-requirements.tsx` and embedded it in Matter Preparation. The UI supports manual requirement creation, applicability/activation, waiting/follow-up, completion, reasoned dismissal/reopening, direct court-appearance association and per-appearance filtering, expected/due/follow-up/review timing edits, source linking/detachment and per-requirement history. Dismissal reasons are included in history snapshots.
- Added `buildFirmAwarenessSnapshot` as a pure, unit-tested aggregation layer; `getFirmAwareness` supplies RLS-filtered matter/source records and integrates a firm-wide attention panel into `FirmOverview` (Today). It surfaces overdue, follow-up, review and near-term items and links to the relevant matter Preparation tab; expected response dates alone and unassessed/inactive records do not trigger alerts.
- Added unit tests for quiet creation defaults, timezone-qualified instants, per-field timing provenance, dismissal reasons, immutable scope/origin inputs and typed source kinds.
- Database tests cover quiet defaults, lifecycle/history snapshots, waiting with a passed expected response but no deadline, per-field timing provenance, IANA timezone validation, trusted-origin enforcement, lawyer-supplied timing provenance, task/event source links, same-matter source validation and direct court-event binding, source soft-detachment/relinking, audited dismissal reasons and reopening, server-set resolution metadata, active-member assignment, source/history write restrictions, cross-firm/suspended-member visibility, ethical-wall denial and revocation/write contention. Template-key uniqueness constraints exist in the schema; end-to-end trusted-template generation tests are deferred until that service exists.
- Added a typed adapter from persisted requirement rows into the pure temporal evaluator, with unit tests for quiet defaults, passed expected dates, provenance mapping and explicit due instants.
- Updated the Awareness Engine specification, architecture and roadmap to distinguish the persistent database foundation from application/UI/event-driven work still outstanding.

### Files changed

- `supabase/migrations/20261221133000_matter_requirement_lifecycle.sql` (new)
- `supabase/migrations/20261221140000_matter_requirement_provenance_and_source_detachment.sql` (new)
- `supabase/migrations/20261221150000_enforce_requirement_origin_provenance.sql` (new)
- `supabase/migrations/20261221160000_allow_lawyer_timing_provenance_updates.sql` (new)
- `supabase/migrations/20261221170000_audit_requirement_resolution_notes.sql` (new)
- `tests/database/requirements.mjs` (new)
- `tests/database/verify.mjs`
- `tests/database/definers.json` (includes the private appearance-match trigger)
- `src/components/legalos/firm-requirement-templates.tsx` (appearance-kind dropdown)
- `src/components/legalos/matter-requirements.tsx` (matching template filtering)
- `src/lib/legalos/requirements-utils.ts` and `src/lib/legalos/requirements-utils.test.ts` (typed appearance contract)
- `src/lib/legalos/requirements.functions.ts` (new)
- `src/lib/legalos/requirements-utils.ts` (new)
- `src/components/legalos/matter-requirements.tsx` (new)
- `src/components/legalos/matter-preparation.tsx`
- `src/components/legalos/client-matter-workspace.tsx`
- `src/components/legalos/firm-overview.tsx`
- `src/components/legalos/matter-preparation.test.tsx`
- `src/lib/legalos/requirements-utils.test.ts` (new)
- `src/lib/legalos/temporal-awareness.ts`
- `src/lib/legalos/temporal-awareness.test.ts`
- `src/lib/legalos/matter-preparation.test.ts`
- `docs/INTELLIGENT-AWARENESS-ENGINE.md`
- `docs/README.md`
- `docs/DEVELOPMENT-ROADMAP.md`
- `docs/ARCHITECTURE.md`
- This handover update.

### Verification and deployment boundary

- The migration is committed to the repository but has **not** been applied to or verified against the hosted Supabase project in this session.
- The disposable PostgreSQL suite replays all five forward-only migrations and exercises real PostgreSQL RLS, triggers and constraints in CI. Earlier iterations caught and corrected a missing trigger-function allowlist entry, a fixture that attempted to bypass the restrictive matter-insert policy, a trusted-origin test assumption, TypeScript contract mismatches and malformed test assertions. The passing [run 1814](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50731602924) validates the requirement lifecycle, source/timing provenance, same-matter source and court-event binding, origin restrictions, dismissal/reopening and existing ethical-wall/write-contention tests. No tests were disabled.
- Generated Supabase TypeScript database types have not been regenerated. The new server functions currently use a narrowly scoped `any` cast for the new tables until the established Supabase CLI type-generation workflow is run; regenerate types before expanding the integration.
- No AI provider, external service, paid plan, live data, Auth setting or Storage configuration was changed.

### Remaining work

1. Inspect the current Supabase migration ledger and schema in an authorised environment before applying these migrations. Verify exact migration versions and object/policy state; repository commits do not mean hosted deployment.
2. Regenerate Supabase TypeScript types through the project's established Supabase CLI workflow; remove the narrowly scoped `any` casts once generated types are available.
3. Build firm-owned, versioned appearance templates and a trusted application service with idempotent, non-destructive reconciliation. Do not ship a universal legal checklist or silently rewrite lawyer-reviewed requirements.
4. Add event-driven reassessment when court dates/orders, tasks, documents and communications change.
5. Add automatic document/email matching with source provenance and lawyer confirmation; do not mark a document reviewed merely because it was received.
6. Add scheduled follow-up/review processing and richer Today prioritisation/deduplication.
7. Validate the workflow with synthetic matters and a criminal-defence practitioner before any real client data is considered.
8. Continue Document Centre integrity, adversarial ethical-wall testing, Australian data residency and independent database-plus-object backup/restore release gates before real client data is used.

## 40. Versioned preparation templates and lawyer reconciliation — 21 December 2026

### Implemented

- Added firm-owned template identities, appearance scope metadata, sequential draft/published versions and immutable published content:
  - `20261221180000_firm_requirement_templates.sql`
  - `20261221190000_update_requirement_template_drafts.sql`
- Added owner-only template management RPCs and a matter-scoped additive apply RPC. Applying a template requires an active owner/solicitor membership, access to the matter and a court event belonging to that same matter.
- Added `FirmRequirementTemplates` to Settings → Workflows & automation. Owners can create templates, edit unpublished drafts, create new versions from the latest published version and publish them.
- Added template application controls to Matter Preparation. A lawyer explicitly selects the template and court appearance; the UI displays the template scope before application.
- New template requirements begin with `applicability_state=unassessed`, `activation_state=not_triggered` and `progress_state=not_started`. Applying a template does not imply every item applies or that any information is missing.
- Template application is idempotent. Stable namespaced item keys prevent duplicate requirements. New versions add new items but do not overwrite, delete or dismiss existing matter requirements.
- Added lawyer reconciliation decisions and persistent review state:
  - `20261221200000_template_reconciliation_decisions.sql`
  - `20261221210000_tighten_template_review_state.sql`
  - A lawyer can keep current wording, update to the template wording, retain a removed item or mark it not applicable.
  - Original template identity/version remains immutable. A separate reviewed-version marker records the later template version considered.
  - Wording updates preserve applicability, progress, timing and assignment. Marking not applicable changes only applicability.
  - Decisions are recorded in append-only requirement history with actor and timestamp.
- Added a persistent reconciliation queue built from application summaries and requirement review markers. Unresolved changes survive navigation/reload; already-reviewed removals are not repeatedly presented.
- Standardised template appearance kinds against the existing court-event enum. The template editor uses a controlled choice list; the matter application UI filters templates to the selected event kind; a database trigger rejects mismatched applications and rolls back any generated rows. Migration: `20261221220000_validate_template_appearance_type.sql`.

- Added authenticated server functions and strict Zod contracts for listing, creating, versioning, publishing, applying and reviewing firm templates.
- Added database and unit tests for template key/item validation, owner/solicitor permissions, immutable publication, sequential versions, idempotent apply, non-destructive changes/removals, all lawyer review decisions, history snapshots, persistent queue behaviour, matching court-event kind (including legacy labels), matter-event binding and ethical-wall/revocation checks.
- Added temporal regression coverage proving unassessed/not-triggered items remain quiet even when a stored date is years in the past; a passed expected-response date without an explicit follow-up is not overdue.

### Migration correction before hosted application

- Clean PostgreSQL replay caught an invalid target-table reference in the template-review backfill in migration `20261221200000`.
- The migration was corrected in the repository before any hosted migration operation. The migration-history verifier contains a one-time, exact old/new blob-hash allowance for this specific correction; all other existing migrations remain byte-for-byte protected.
- This does not establish hosted deployment status. The live Supabase migration ledger and objects still require independent verification before deployment.

### Files changed

- `supabase/migrations/20261221180000_firm_requirement_templates.sql` (new)
- `supabase/migrations/20261221190000_update_requirement_template_drafts.sql` (new)
- `supabase/migrations/20261221200000_template_reconciliation_decisions.sql` (new; corrected before hosted application)
- `supabase/migrations/20261221210000_tighten_template_review_state.sql` (new)
- `supabase/migrations/20261221220000_validate_template_appearance_type.sql` (new)
- `tests/database/requirements-templates.mjs` (new)
- `tests/database/verify.mjs`
- `tests/database/definers.json`
- `tests/database/history.mjs`
- `src/lib/legalos/requirements-utils.ts`
- `src/lib/legalos/requirements-utils.test.ts`
- `src/lib/legalos/requirements.functions.ts`
- `src/components/legalos/firm-requirement-templates.tsx` (new)
- `src/components/legalos/firm-settings.tsx`
- `src/components/legalos/matter-requirements.tsx`
- `src/components/legalos/personal-settings.test.tsx`
- `docs/INTELLIGENT-AWARENESS-ENGINE.md`
- `docs/DEVELOPMENT-ROADMAP.md`
- `docs/ARCHITECTURE.md`
- This handover update.

### Verification status

- The initial template table migration replayed successfully in CI.
- The first full template test run reached the migration-history check and then the disposable PostgreSQL suite. It caught the invalid lateral backfill reference; that was corrected before any hosted migration operation.
- GitHub Actions run 1853 passed the isolated PostgreSQL migration/RLS suite and the application tests, lint, production build and TypeScript check for commit `cea8783`.
- Run 1855 passed all checks for commit `3c202d8`, including legacy appearance-label matching in the matter template selector.
- Run 1856 passed all checks for current code commit `0a73329`, including the shared legacy-label normalizer and regression test. The latest verified code head is green.
- No hosted Supabase schema, Auth, Storage, project setting or client data was changed or verified.

### Next priorities

1. Add typed per-item applicability, activation triggers, dependencies and event-relative timing offsets. Preserve quiet defaults and keep unassessed items out of Today.
2. Implement deterministic reassessment when court dates/orders, disclosure, documents, communications and tasks change; reschedule only firm-workflow-derived dates and preserve independent lawyer/court dates.
3. Regenerate Supabase TypeScript database types through the established CLI workflow and verify them against the full schema.
4. Verify the hosted migration ledger and schema before considering any migration deployment; do not apply these migrations to hosted Supabase until reviewed.
5. Improve Today prioritisation and deduplication across requirements, tasks, court events and communications.
6. Validate the workflow using synthetic matters and practitioner feedback; do not use real confidential client data in the current unapproved environment.
7. Continue Document Centre integrity, adversarial ethical-wall testing, Australian data residency and independent database-plus-object backup/restore release gates.

## 12. LegalOS Intelligence — initial matter AI foundation (22 December 2026)

### Product decisions confirmed
- Provider strategy: flexible/provider-independent.
- Knowledge scope: firm-wide target, including authorised matter documents, firm-approved precedents, templates and internal knowledge.
- First build: matter-scoped document Q&A.

### Repository implementation started
- Created draft PR [#92 — Add provider-neutral matter AI foundation](https://github.com/EtoNoy/LegalOS-1.0/pull/92) from branch `ai/matter-intelligence-foundation`. It is not merged; `main` remains unchanged.
- Added `src/lib/legalos/ai/contracts.ts` with typed AI tasks, requests, provider adapter contracts, trusted matter context and document/version/page citation provenance.
- Added `src/lib/legalos/ai/matter-ai.ts` with a testable matter Q&A orchestration core. It resolves authorised context before retrieval, constrains retrieved passages to the authorised firm/matter/document set, treats document text as untrusted evidence and rejects unknown citation IDs.
- Added `src/lib/legalos/ai/matter-ai.test.ts` for access ordering, cross-matter rejection, citation validation, prompt boundaries and no-source behaviour.
- Added `docs/LEGALOS-INTELLIGENCE-ARCHITECTURE.md` and recorded the initial implementation state in the Phase 2 roadmap.

### Verification
- CI run [50998833877](https://github.com/EtoNoy/LegalOS-1.0/actions/runs/50998833877), commit `8bddfc172cab9d50afa447b1f1b8a80bb92f858f`: application tests, lint, production build, TypeScript check and PostgreSQL migration/access tests all passed.
- No database migration, live Supabase change, provider account, API key, paid service or real client document was used.
- This is an orchestration contract/foundation, not a live AI feature. There is no concrete provider adapter, extraction/OCR/indexing pipeline, authenticated server function, matter UI or persistent AI audit store yet.

### Next implementation priorities
1. Implement the server-side access/context resolver using existing firm membership, `can_access_matter` and document-level access checks; never trust browser-supplied document allow-lists.
2. Design the derived document-text/chunk index and its RLS/ethical-wall behaviour against the existing immutable document/version model.
3. Implement synthetic-only extraction and indexing tests, including version replacement, deletion and access revocation.
4. Add a provider adapter only after selecting the initial provider and reviewing data-processing terms, Australian residency, retention, training and subprocessors.
5. Add matter UI and persistent audit/usage controls after the secure retrieval path is proven.
