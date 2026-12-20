# LegalOS Product Blueprint

**Status:** Living implementation blueprint  
**Last reviewed:** 18 December 2026  
**Owner:** Product owner  
**Master vision:** [LEGALOS-MASTER-VISION.md](vision/LEGALOS-MASTER-VISION.md)

> This blueprint translates the master vision into a practical product structure. It is not a promise that every described capability is already implemented. The current code, live database and development handover remain the authority for implementation status.

## 1. Product definition

LegalOS is an all-in-one practice-management system for **small Australian law firms with 1–3 practising lawyers**. It brings the essential work of running a legal practice into one connected, organised workspace: clients and enquiries, matters, documents, tasks, calendars, correspondence, time and billing.

**Primary product promise:** a lawyer should be able to understand what needs attention, find the information they need and complete everyday work without fighting the software, hunting through disconnected systems or entering the same information repeatedly.

LegalOS should be powerful in capability but simple in presentation. It is not a stripped-down product that omits important practice needs; it is a complete small-firm toolkit whose complexity is handled by the product rather than pushed onto the lawyer.

The first validation environment is Frontline Lawyers, an Australian criminal-defence practice. Build around the real workflows of a 1–3 lawyer firm first. Keep the domain model extensible where sensible, but do not let hypothetical enterprise requirements dictate the initial experience.

## 2. Product principles

1. **Clarity before complexity.** Every screen, label, status and action should be understandable without training or decoding internal terminology.
2. **Complete small-firm practice management.** Cover the essential operational needs of a 1–3 lawyer firm, including CRM, clients, matters, documents, tasks, calendar, correspondence, time and billing.
3. **One connected system.** Information should be entered once and reliably flow between related clients, matters, documents, tasks, events, time entries and invoices.
4. **Matter-centred work.** A matter is the principal context for legal work. A lawyer should be able to move naturally from a matter to its people, documents, events, tasks, activity and billing.
5. **Findability by design.** Use predictable organisation, meaningful names, useful search and clear relationships so information is easy to locate later.
6. **Efficient everyday actions.** Make frequent tasks fast, reduce duplicate entry and avoid unnecessary navigation or confirmation steps. Keep appropriate review for consequential actions.
7. **Calm, consistent interface.** Reuse familiar layouts, terminology, controls and interaction patterns. Avoid visual noise, competing priorities and decorative complexity.
8. **Progressive disclosure.** Show the information needed for the current task first. Keep advanced settings and less frequent actions available without making every screen feel crowded.
9. **Trustworthy information.** Distinguish verified records, user-entered notes, imported material, AI-generated suggestions and synthetic demonstration data.
10. **Security by design.** Firm boundaries, active membership, roles and matter ethical walls must be enforced server-side and in PostgreSQL—not merely hidden in the interface.
11. **Human control.** AI may retrieve, explain, prepare and recommend. Consequential legal, financial, client-facing or destructive actions require clear user review and approval.
12. **Incremental delivery.** Inspect existing behaviour before changing it. Improve or complete existing workflows rather than building duplicate screens or systems.
13. **Evidence before claims.** A feature is not production-ready merely because a screen or migration exists. Verify deployed configuration, tests, permissions, failure paths and recovery.

### 2.1 Clarity and ease-of-use requirements

These requirements apply to every new feature and every substantial redesign.

- **Plain language:** Prefer familiar legal-practice language. Avoid unexplained technical terms, internal database terminology and unnecessary abbreviations.
- **Obvious next step:** Each page should make its primary action and the next useful action easy to identify.
- **Consistent placement:** Search, filters, create actions, save/cancel controls, page headings and record actions should appear in predictable places.
- **Useful defaults:** Pre-fill safe, contextually obvious values. Do not make users configure options they rarely need.
- **Visible context:** Always make clear which firm, client or matter a user is working in before they create or change records.
- **Helpful feedback:** Confirm successful saves, explain validation errors in plain language and preserve user input when a recoverable error occurs.
- **Good empty states:** Explain what belongs in an empty section and provide a relevant next action; do not show unexplained blank panels.
- **Scannable information:** Use clear headings, sensible grouping, readable density and meaningful status labels. Do not rely on colour alone.
- **Accessible interaction:** Support keyboard use, readable contrast, screen readers, reduced motion and responsive layouts.
- **No feature without a workflow:** A feature must have a clear user, purpose, entry point, successful path, failure path and relationship to the rest of the practice.
- **Measure simplicity:** Validate common tasks with real lawyers. Record completion time, avoidable steps, errors, confusion and whether users can find the right information without help.

A feature should not be approved merely because it is technically possible or visually attractive. It must make the practice easier to run.

## 3. Intended customers and users

### Initial customer profile
- Australian law firms with **1–3 practising lawyers**.
- Initial validation environment: Frontline Lawyers.
- Initial practice focus: criminal defence, while keeping core records and workflows sufficiently general for later small-firm practice areas.
- The first release is optimised for a small team where lawyers may also handle their own administration. Do not design the everyday experience around enterprise departments, large IT teams or complex firm hierarchies.

### User roles
The current application uses firm membership roles including owner, solicitor and staff. The exact permissions must continue to be defined in database policies and server-side functions, not inferred from role labels in the UI.

- **Firm owner:** firm administration, membership and authorised financial/operational controls.
- **Solicitor:** legal work and permitted matter, document and financial workflows.
- **Staff:** operational work according to explicit permissions; access to restricted matters must never be assumed.
- **Future roles:** configurable permission presets and practice-specific roles only after a clear permission model and migration path are designed.

## 4. Product structure

The long-term product has six connected pillars and the following primary workspaces. Some are live, some are partially implemented, and some remain future scope.

| Workspace | Purpose | Core relationships |
|---|---|---|
| Dashboard / Today | Surface urgent work, deadlines, tasks, enquiries and next actions | Matters, tasks, events, enquiries, billing |
| Document Centre | Secure document filing, search, preview, versioning and recovery | Firm, client, matter, folder, version, audit |
| Clients and contacts | Maintain people, organisations, enquiries and client history | Clients, contacts, matters, communications |
| Matters | Central workspace for each legal engagement | Client, parties, events, tasks, documents, time, billing |
| Tasks, calendar and workflows | Capture, assign and progress work | Matter, assignee, due date, event, notification |
| Billing and financial management | Time, invoices, payments and financial visibility | Firm, client, matter, time entries, invoice, payment |
| Communications | Record and eventually integrate email, calls and correspondence | Client, matter, contact, activity |
| Client portal | Secure client-facing exchange and updates | Client identity, matter permissions, documents, messages |
| Settings and firm administration | Control firm identity, users, roles, preferences and configuration | Firm, membership, preferences, audit |

The navigation may group these into fewer visible departments. The table describes product capabilities, not a requirement for a fixed number of sidebar items.

## 5. Core domain concepts

- **Firm:** tenant boundary for firm-owned information.
- **Profile:** authenticated person identity; not a substitute for firm membership.
- **Firm membership:** links a person to a firm, with role and active/suspended state.
- **Client:** a person or organisation represented or served by a firm.
- **Enquiry:** prospective client or incoming request before conversion.
- **Matter:** legal engagement/work file, normally linked to a client and containing matter-specific records.
- **Matter party / related person:** a person or organisation involved in a matter in a defined capacity.
- **Document:** logical filed record with client/matter/folder context and metadata.
- **Document version:** immutable version and storage-object reference; never silently overwrite an existing version.
- **Task / event:** assigned work or scheduled matter/firm event.
- **Communication / activity:** recorded interaction or internal activity with appropriate visibility.
- **Time entry:** recorded work, with auditable correction rather than silent mutation.
- **Invoice / invoice item / payment:** financial records with role, matter-access and transactional controls.
- **Audit event:** traceable record of material activity and changes.

Use existing schema and domain types. Do not introduce parallel entities or rename domain concepts without inspecting all application and migration dependencies.

## 6. Key end-to-end workflows

### Enquiry to matter
Receive an enquiry → record contact and source → perform conflict/duplicate checks → follow up → convert to client/matter through a validated transaction → retain relevant history.

### Matter lifecycle
Create matter → identify client and parties → set responsibility and status → capture key dates/events → manage tasks and documents → record communications and time → bill → close/archive under a future retention policy.

### Document lifecycle
Select or create filing context → upload to private storage → create immutable version metadata → verify upload and integrity → make available only after successful finalisation → preview/download through short-lived authorised access → record activity → create later versions without destroying history → recover failed uploads safely.

### Work and billing
Capture time against the correct matter → allow authorised correction with audit history → create a draft invoice → validate line items, tax and currency → review → issue/send only through an explicit workflow → record payments idempotently → reconcile and report.

### AI-assisted legal work (future capability)
Select an authorised matter and task → resolve the user's permissions → retrieve only permitted records and approved sources → generate a clearly labelled draft/answer with source references → let the lawyer inspect and edit → save a version to the intended matter → retain appropriate audit and provenance metadata.

### Mobile assistant (future capability)
Authenticate using the same identity and permissions → ask or dictate → retrieve or prepare using the same backend and AI policy → present source-grounded results → require approval for consequential actions. Mobile must not have a weaker authorisation model or a separate source of truth.

## 7. LegalOS Intelligence — future product layer

LegalOS Intelligence is a shared AI capability, not a collection of unrelated chat widgets.

Planned capabilities:
1. Legal Drafting Studio: create and revise letters, advices, submissions, affidavits, correspondence and other legal work from authorised matter context and firm-approved templates.
2. Matter AI: explain matter history, summarise records, build chronologies, identify missing information and surface next actions.
3. Document Intelligence: classify, extract, summarise, compare and search document content.
4. Contract and document review: identify clauses, issues, deviations and questions for lawyer review.
5. Legal research assistant: retrieve from approved legal research sources and provide verifiable citations. Never fabricate cases, legislation or quotations.
6. AI workflows: prepare tasks, notes, reminders and drafts with human approval gates.
7. Firm intelligence: authorised operational summaries and trends without exposing matter-restricted data.

### AI trust and control requirements
- One central orchestration and policy layer for all AI surfaces.
- Provider/model abstraction (for example OpenAI and Anthropic), with model selection based on task quality, latency, cost and provider terms.
- Authorisation and ethical-wall checks before any matter context is assembled or sent to a provider.
- Clear separation of user instructions, retrieved evidence, legal sources and generated text.
- Source references for factual answers about firm records; state when information is missing or ambiguous.
- No fabricated client facts, legal citations, document contents or actions.
- Provider review: retention, model training, confidentiality, subprocessors, processing locations, deletion, security and contractual terms.
- Usage metering, cost controls, auditability, rate limits and failure handling.
- Human review before external communications, legal advice finalisation, filing, payment, deletion, or other consequential actions.

No AI provider integration is currently established merely by this blueprint. Build only after architecture, provider terms, security and product scope are approved.

## 8. Cross-product capabilities

- **Quick Add:** fast creation of supported records and workflows, with permissions and validation identical to the full workflow. Existing capabilities must be inspected before adding new modes.
- **Global search:** permission-aware search across the records the user can access, with matter ethical walls applied consistently.
- **Notifications and activity:** actionable, scoped, non-leaking alerts with user preferences.
- **Customisation:** personal preferences and firm configuration kept separate, validated and auditable where appropriate.
- **Integrations:** Microsoft 365/Outlook, Google Workspace, e-signature, payments, accounting, external storage, legal research and communications providers—each requiring explicit provider and permissions design.
- **Import/export:** controlled migration, export and portability with audit and data-integrity checks.
- **Accessibility and responsive design:** keyboard, screen-reader, contrast, reduced-motion and mobile support.

## 9. Security, privacy and operational requirements

- Firm isolation and matter ethical walls enforced by RLS and server-side checks.
- Explicit membership and role validation on every privileged operation.
- Safe SECURITY DEFINER functions with pinned search paths and narrow execution grants.
- Private document storage, opaque object keys, short-lived signed access, immutable versions and audited lifecycle operations.
- No service-role credentials in browser code or repository.
- Secrets only in approved secret management.
- MFA, secure sessions, appropriate password controls and account recovery.
- Audit records protected from ordinary member modification.
- Backups for database and document objects, independent recovery testing, retention and legal-hold design.
- Malware scanning, safe file handling, OCR/content indexing and processing queues before representing the Document Centre as fully featured.
- Monitoring, error reporting, rate limiting, quotas, incident response and support processes.
- Data residency and provider/subprocessor assessment. The currently connected Supabase project reports region `ap-northeast-1`; do not represent it as Australian-resident. Confirm an appropriate region and contractual requirements before real client-data use.

## 10. Commercial and jurisdiction direction

- Initial jurisdiction: Australia.
- Support Australian legal terminology, GST/tax configuration, AUD and firm-configurable currency, local date/time conventions and relevant professional obligations.
- Subscription tiers (for example Essential, Professional and Enterprise) are a future commercial decision; pricing and included AI usage are not fixed by this document.
- Do not promise trust accounting, legal compliance, court integrations, data residency, security certification or enterprise SLAs until implemented and independently verified.

## 11. Scope discipline and acceptance

Before starting a feature:
1. Locate the current UI, server functions, database objects, migrations and tests.
2. Identify existing behaviour and the exact gap.
3. Confirm the user journey, permissions, data model and failure states.
4. Prefer extending an established domain workflow over creating a parallel system.
5. Add automated tests for business rules, access boundaries and failure paths.
6. Verify the real runtime when a change depends on Supabase, Storage, Auth or external services.
7. Update the roadmap and handover with the result.

A feature is not complete because its screen renders. Completion means the end-to-end workflow is connected, validated, permission-safe, tested, recoverable and accurately documented.

## 12. Relationship to other project documents

- [Master Vision](vision/LEGALOS-MASTER-VISION.md): long-term ambition; intentionally stable.
- [Development Roadmap](DEVELOPMENT-ROADMAP.md): sequenced work and exit criteria.
- [Architecture](ARCHITECTURE.md): actual system structure and approved technical direction.
- [Development Handover](DEVELOPMENT-HANDOVER.md): current state, last verified commit, tests, live Supabase state and next actions.
- Root `AGENTS.md`: mandatory instructions for coding agents.
- Root `CLAUDE.md`: Claude Code entry point that imports the shared agent instructions.
- Existing design and security documents: detailed subsystem requirements; update them rather than duplicating their content.
