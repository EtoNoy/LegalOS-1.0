# LegalOS Product Blueprint

**Status:** Living implementation blueprint  
**Last reviewed:** 18 December 2026  
**Owner:** Product owner  
**Master vision:** [LEGALOS-MASTER-VISION.md](vision/LEGALOS-MASTER-VISION.md)

> This blueprint translates the master vision into a practical product structure. It is not a promise that every described capability is already implemented. The current code, live database and development handover remain the authority for implementation status.

## 1. Product definition

LegalOS is a legal-practice operating system: one connected environment for a firm's matters, clients, documents, people, tasks, communications, finances and workflows, with an integrated intelligence layer.

The first practical product is being developed around the needs of a small Australian criminal-defence practice (Frontline Lawyers), with a product architecture that can be extended to other small and medium-sized firms. Do not prematurely design every enterprise capability into the first release, but avoid decisions that unnecessarily prevent future multi-firm, multi-practice-area or mobile support.

**Product promise:** a lawyer should be able to understand and progress their work without having to hunt through disconnected applications, duplicate information or lose track of the next action.

## 2. Product principles

1. **One connected system.** Clients, matters, documents, tasks, correspondence, time and billing should share reliable relationships.
2. **Documents are foundational.** Secure filing, retrieval, version history, permissions, integrity and recovery are core product capabilities, not an optional attachment feature.
3. **Matter-centred work.** A matter is the principal context for legal work. A user should be able to move from a matter to its people, documents, events, tasks, activity and billing.
4. **Trustworthy information.** Distinguish verified records, user-entered notes, imported material, AI-generated suggestions and synthetic demonstration data.
5. **Security by design.** Firm boundaries, active membership, roles and matter ethical walls must be enforced server-side and in PostgreSQL—not merely hidden in the interface.
6. **Human control.** AI may retrieve, explain, prepare and recommend. Consequential legal, financial, client-facing or destructive actions require clear user review and approval.
7. **Calm, premium usability.** Prioritise clarity, speed, consistency, accessibility and responsive layouts over visual novelty.
8. **Incremental delivery.** Inspect existing behaviour before changing it. Improve or complete existing workflows rather than building duplicate screens or systems.
9. **Provider independence where practical.** Keep AI providers, object storage and external integrations behind controlled service boundaries where that reduces future migration risk.
10. **Evidence before claims.** A feature is not production-ready merely because a screen or migration exists. Verify deployed configuration, tests, permissions, failure paths and recovery.

## 3. Intended customers and users

### Initial customer profile
- Australian sole practitioners and small legal practices.
- Initial validation environment: Frontline Lawyers.
- Initial practice focus: criminal defence, while keeping core records and workflows sufficiently general for later practice areas.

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
