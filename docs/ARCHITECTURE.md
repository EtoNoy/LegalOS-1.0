# LegalOS System Architecture

**Status:** Current architecture and approved direction  
**Last verified:** 21 December 2026  
**Repository:** `EtoNoy/LegalOS-1.0`  
**Primary branch:** `main`

> This document describes the architecture visible in the repository and connected services. Future AI, mobile, enterprise and self-hosting capabilities are clearly labelled as planned—not existing functionality.

## 1. System overview

LegalOS is a web application with a shared application codebase and a Supabase-backed data platform.

```text
Lawyer / firm staff
        |
        v
LegalOS web application
React + TypeScript + TanStack Start + Vite + Tailwind
        |
        +---- Browser-side authenticated Supabase client
        |
        +---- TanStack server functions
                    |
                    +---- Supabase Auth (identity and JWT)
                    |
                    +---- PostgreSQL (domain records, RLS, RPCs, audit)
                    |
                    +---- Supabase Storage (private document objects)
```

The application is connected to Lovable for project editing/hosting workflows, but GitHub is the source of truth for code and database migrations. Lovable is not the database source of truth.

### Current technology inventory

| Layer | Current technology | Notes |
|---|---|---|
| UI | React 19, TypeScript | Existing application interface |
| Application framework | TanStack Start / TanStack Router | Authenticated and public route structure |
| Build/runtime tooling | Vite 8, Bun | See root `package.json` |
| Styling | Tailwind CSS 4 | Existing design system and components |
| Data fetching/state | TanStack Query and application domain functions | Inspect existing hooks before adding another state layer |
| Authentication | Supabase Auth | Email/password and JWT claim verification are present |
| Database | Supabase PostgreSQL 17 | RLS, SQL functions/RPCs, triggers and migrations |
| File storage | Supabase Storage | Private `legal-documents` bucket; immutable version metadata |
| Tests | Vitest and GitHub Actions | Tests, TypeScript check and production build in CI |
| Source control | GitHub | `main` is the user's requested direct-development branch |
| Project integration | Lovable | Connected to GitHub; not a substitute for GitHub or Supabase |

Verify versions in `package.json` and the live service before relying on this inventory.

## 2. Source-of-truth boundaries

- **GitHub:** application source, SQL migrations, tests, architecture decisions and project documentation.
- **Supabase:** live authentication, database schema/data, RLS, database functions, Storage buckets/policies and deployed configuration.
- **Lovable:** connected project editor and potential hosting/deployment surface. Commits to the connected branch sync to the Lovable project.
- **External providers:** their own services and credentials; configuration must be documented without committing secret values.

A source-code change does not prove a live service change has happened. A migration commit is not proof it has been applied. A successful migration is not proof the application workflow works. Record all three states separately.

**Environment separation:** the generated browser client at `src/integrations/supabase/client.ts` is transformed by a Vite pre-build plugin rather than edited directly. All builds require `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; the plugin rejects secret/service-role keys, non-HTTPS build URLs and unexpected generated-client formats. CI verifies the compiled bundle uses the configured target. The authenticated server runtime separately reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; these must match the browser target. Explicit local development uses `LEGALOS_LOCAL_DEV=1` with a loopback URL. This guard does not create separate staging/production projects or settle data residency. Service-role keys and provider secrets must remain server-side.

## 3. Supabase architecture

Supabase is the current backend platform. The application uses its PostgreSQL database, Auth and private Storage. PostgreSQL is the source of truth for firm records and access policy.

### Live project snapshot

The following is a historical, dated snapshot rather than a continuously refreshed status feed.

**20 December 2026 verification**
- Project ref: `lxrairlqtdyfdoasuytw`.
- Status: `ACTIVE_HEALTHY`.
- PostgreSQL: 17.12.
- Reported region: `ap-northeast-1`.
- Applied migrations: 97 (latest recorded ledger version `20261220001543`).
- Repository migrations: 97.
- Live and repository migration version lists matched on that date, before the three later repository-only migrations were added.

**28 December 2026 handover**
- The repository now contains 132 migration files through `20261228210000`; the hosted synthetic-project ledger remains at 127 applied versions through `20261228013551`. The five latest repository migrations are not applied to the hosted project.
- The latest recorded project inspection still identified `ap-northeast-1`; no Australian-region migration has been performed.
- The connected organisation was last verified on the Supabase Free plan. Recheck the current plan, region, migration ledger and provider configuration before relying on this snapshot.

**Data-residency and production warning:** `ap-northeast-1` is not an Australian region. Do not claim Australian data residency or place real client information in this project on the assumption that it is hosted in Australia. Confirm the required jurisdiction, available Supabase regions, contractual terms and migration implications before production use. A region change requires a deliberate migration/redeployment plan; it is not a simple settings toggle. The handover also records that independent backup destination/key custody, provider recovery, hosted malware scanning and real-firm browser verification remain incomplete. Treat the connected project as synthetic development infrastructure, not production hosting.

### Data and authorisation model

- Firm-owned records are tenant-scoped.
- Profiles and firm memberships are distinct concepts.
- Firm membership and role are evaluated on the server/database.
- RLS is a required security boundary, not an optional convenience.
- Matter ethical walls restrict access to otherwise firm-visible records.
- Privileged server operations use authenticated server functions and narrowly scoped database RPCs.
- Ordinary firm operations must not use a service-role client to bypass RLS.
- SECURITY DEFINER functions require safe search paths, fully qualified references where practical, explicit caller checks and narrow grants.
- Audit events must not be writable or modifiable by ordinary members.
- Cross-firm and cross-matter isolation must be tested adversarially, not assumed from policy inspection.

### Document storage model

- PostgreSQL stores document records, filing metadata, version metadata, permissions, audit information and object references.
- Supabase Storage stores document bytes in a private bucket.
- Document versions are immutable; a new upload creates a new version.
- Access is checked before a short-lived signed preview/download is issued.
- Upload finalisation and failed-upload cleanup must be verified against the underlying object state.
- Finalisation now requires recorded SHA-256 metadata. The current browser path computes that digest client-side; this is a completeness/integrity reference, not proof that the stored bytes match. The managed-intake scanner independently downloads and compares bytes before a clean verdict, but ordinary Document Centre uploads do not yet pass through that mandatory server-side verification gate.
- The current application upload limit is 50 MiB; this is an application limit, not a statement of total platform capacity.

**Current implementation and remaining controls (28 December 2026):** the repository now contains a hosted matter-index pipeline, OCR/text extraction and hybrid text/vector retrieval for opted-in synthetic testing; these are distinct from the ordinary Document Centre upload path and do not establish complete firm-wide document ingestion. The managed-intake operator workflow has a durable ledger and hosted scan gate, with local ClamAV rehearsal and synthetic scale tests. Ordinary browser uploads still lack a persistent cross-reload queue and a verified hosted malware-scanning/quarantine gate. Independent off-site Storage backup, independent key custody, provider-level restore, retention/legal-hold workflows, production quotas and Australian-region deployment remain open. Database backups alone do not prove that document objects can be restored. See the dated handover and operational runbooks for exact test boundaries.

See [ADR-001 — Supabase and enterprise document storage](architecture/ADR-001-supabase-and-enterprise-document-storage.md) and the existing `DOCUMENT-CENTRE-DESIGN.md`, `DOCUMENT-STORAGE-IMPLEMENTATION.md` and `SECURITY-REVIEW.md`.

## 4. Migration discipline

1. Inspect live schema, policies, functions, triggers, constraints, indexes and dependent application code before writing SQL.
2. Add a new timestamped migration under `supabase/migrations/`.
3. Never edit, rename, delete or reorder a migration already applied to a shared database.
4. Run migration regression tests and inspect the SQL for transactionality, security and clean-database ordering.
5. Apply to a separate staging/test project first when available.
6. Apply to the connected project only under the product owner's standing authorisation, while avoiding irreversible or cost-incurring service changes.
7. Verify the live migration ledger and the resulting live objects after application.
8. Update generated database types using the established generation process.
9. Update the handover with the exact migration state and any deployment caveats.

The user has authorised the assistant to make necessary Supabase backend changes alongside repository development. This is not authorisation to upgrade paid plans, purchase services, incur new recurring charges or make unrelated destructive changes.

## 5. Awareness Engine — deterministic foundation and planned architecture

The Awareness Engine is the shared domain capability for understanding requirements across matters, tasks, court events, documents, communications and firm operations. Its product and technical behaviour is specified in [INTELLIGENT-AWARENESS-ENGINE.md](INTELLIGENT-AWARENESS-ENGINE.md).

### Current implementation

- `src/lib/legalos/temporal-awareness.ts` provides a pure deterministic evaluator for applicability, activation, progress, expected dates, actual due dates, follow-up dates and review dates, plus an adapter for persisted requirement rows.
- The evaluator keeps unassessed, not-applicable and not-triggered requirements quiet; a passed expected response date alone does not become overdue.
- The Matter Preparation workspace uses the evaluator for task deadlines and presents unrecorded matter context neutrally.
- Migrations `20261221133000_matter_requirement_lifecycle.sql`, `20261221140000_matter_requirement_provenance_and_source_detachment.sql`, `20261221150000_enforce_requirement_origin_provenance.sql`, `20261221160000_allow_lawyer_timing_provenance_updates.sql` and `20261221170000_audit_requirement_resolution_notes.sql` add `matter_requirements`, `matter_requirement_sources` and `matter_requirement_history`, then extend them with per-field timing provenance, validated IANA time zones, soft-detachable source links, trusted origin enforcement and audited resolution notes.
- Requirement records are matter-scoped, link optionally to a court event, and separate origin, applicability, activation, progress, waiting party, expected time, due time, follow-up time, review time, per-field timing provenance and optional validated IANA time zone.
- Typed source links validate that the referenced existing matter/client/event/task/document/communication/disclosure/evidence record belongs to the same firm and matter. They store a short label, not copied source content. Link identity is immutable; authorised users can soft-detach a link, and that action is retained in history.
- Database triggers validate active assignees, immutable creation identity, resolution metadata, timezone names, source-to-matter relationships, and serialize writes with ethical-wall changes.
- RLS policies independently enforce active firm membership and matter access. Authenticated users can read/create/update requirements, append source links, detach active source links and read history; ordinary users cannot delete requirements, change source identity or write history directly.
- `src/lib/legalos/requirements.functions.ts` exposes authenticated server functions for scoped reads, create/update, source linking and detachment. Strict schemas require timezone-qualified instants and preserve quiet defaults.
- `src/components/legalos/matter-requirements.tsx` is embedded in Matter Preparation and supports manual requirement creation, assessment, activation, waiting/follow-up, completion, reasoned dismissal/reopening, optional direct court-appearance association and per-appearance filtering, timing edits, source linking/detachment and a per-requirement history view. The resolution note is included in the append-only history snapshot; reopening clears the current note while preserving the original dismissal reason in history.
- `getFirmAwareness` evaluates active, applicable requirement records under RLS through the pure `buildFirmAwarenessSnapshot` aggregator; `FirmOverview` surfaces overdue, follow-up, review and near-term items with links back to the matter. Unassessed, inactive, not-applicable and waiting-without-follow-up records stay out of the attention queue.
- Migrations `20261221180000_firm_requirement_templates.sql` and `20261221190000_update_requirement_template_drafts.sql` add firm-owned template identities, immutable published versions, draft versions and idempotent matter-appearance application history.
- Four SECURITY DEFINER workflows create templates, create/update drafts, publish versions and apply the current published version. They require owner authority for template management; application requires an active owner/solicitor membership and access to the selected matter and court event.
- `FirmRequirementTemplates` is embedded in owner-only Settings → Workflows & automation. Owners can create a scoped template, edit an unpublished draft, create a new version from the latest published version and publish it.
- `MatterRequirementsPanel` can apply a published template to a selected court appearance. Stable namespaced item keys prevent duplicates. Newly generated items begin unassessed, not triggered and not started; applying a template does not declare every item applicable or overdue.
- Applying a newer version is additive. New items are inserted; changed existing items and items removed from the template are returned as a reconciliation summary. Existing requirement titles, progress, applicability and lawyer decisions are never silently overwritten, dismissed or deleted.
- Lawyers can explicitly keep current wording, adopt new template wording, retain an item removed from the template or mark it not applicable. These decisions update a reviewed-version marker and are captured in the append-only requirement history; progress, timing and assignment are preserved.
- The Matter Preparation panel rebuilds its outstanding reconciliation queue from persisted template-application summaries and requirement review markers, so unresolved decisions survive navigation and reload. Repeated application does not repeatedly prompt about already-reviewed removals.
- Database tests cover owner-only template management, published-version immutability, idempotent application, changed/removed-item preservation, all four lawyer decisions, history snapshots, matter-event binding, cross-firm denial and matter ethical-wall/revocation contention.
- Database triggers and input schemas restrict authenticated users to lawyer-origin manual requirements; the trusted template RPC is the only current workflow that creates firm-template origin records. Court/procedural/AI origins remain reserved for future trusted generators. Timing-source labels are lawyer-supplied provenance and should be backed by linked source records.

### Not yet implemented

- Template applicability rules and automatic template selection based on matter and appearance metadata.
- Automatic activation/reassessment from court-event, document, communication and task changes.
- Event-driven reassessment when court dates, orders, tasks, documents or communications change.
- Scheduled follow-up/review processing and firm-local business-day calculations.
- Unified awareness aggregation for Today and matter workspaces.
- AI interpretation or automatic completion suggestions.

### Planned architecture

```text
Authorised LegalOS records
        |
        v
Change/event detection
        |
        +---- Deterministic rules and templates
        |
        +---- AI interpretation (later, optional)
        |
        v
Requirement lifecycle and temporal evaluation
        |
        v
Prioritisation, explanation and provenance
        |
        v
Lawyer confirmation / action / resolution
        |
        v
Audit and reassessment
```

The deterministic rules and temporal layer must work without an AI provider. AI may identify possible information, relationships and progress from authorised sources, but it must not create authoritative legal requirements or silently change confirmed records.

Template definitions, draft/publish workflows, additive appearance application and explicit lawyer reconciliation decisions are implemented in the repository and covered by disposable PostgreSQL tests. The migrations are committed to the repository; hosted Supabase application has not been verified or changed in this session. Event-driven reassessment and template matching/applicability rules remain unfinished.

## 6. AI architecture — partially implemented, synthetic-first

LegalOS now has several distinct AI/evidence capabilities. They must not be described as one fully deployed, firm-wide AI system. The implementation is substantial, but provider verification, production controls and real-firm approval remain incomplete.

### A. Matter-scoped on-demand analysis

The original matter Q&A path authenticates through LegalOS server functions, resolves matter access, retrieves bounded current document versions, validates source identity and returns source-linked excerpts. The early path has strict per-file/request/page limits and does not prove that every document was read. It must be treated as a bounded evidence review, not exhaustive matter knowledge.

### B. Hosted document indexing and firm evidence search

The synthetic Tokyo project has a JWT-verified `matter-index` worker, private job/chunk storage, pgvector and full-text retrieval, scheduled dispatch, retries, segmented PDF processing, OCR provenance and page-level coverage. The 28 December handover records worker v15 and migration ledger through `20261228013551`. The separate firm evidence search is explicitly enabled only when the server is configured with `LEGALOS_HOSTED_INDEX=1` and the synthetic `LEGALOS_AI_TEST_FIRM`. It returns a bounded set of source excerpts; it is not a general production-wide index.

The retrieval server rechecks current caller-visible document IDs, current versions, matter links and firm role after the worker returns. This is important defence in depth, but the UI cannot continuously revoke text already displayed, and no access check can recall bytes already sent to an external processor.

### C. Drafting and generation

The authenticated drafting workspace supports working copies, autosave, revision restore, conflict recovery, reviewable generation and paragraph rewrites. A server-side gateway path exists. Synthetic tests and local model smoke checks are not equivalent to a validated commercial provider integration or a production confidentiality assessment. Provider responses in recent search/AI tests have been mocked. No real-client provider use is approved.

### D. Required controls and limitations

- Provider secrets remain server-side; browsers must never receive provider credentials.
- Resolve active firm membership, role, matter access and ethical walls before retrieval and again before generation or returning sources.
- Treat source text as untrusted evidence. Validate citation IDs against the exact source set supplied to the model.
- Distinguish recorded facts, lawyer-reviewed facts, inferences, contradictions and unknowns. Absence from retrieved passages is not proof that a fact does not exist.
- Keep drafts as drafts until a lawyer reviews and approves them. AI must not independently file documents, send correspondence, change authoritative matter facts or make legal decisions.
- Keep deterministic dates, deadlines, requirement lifecycle and access decisions outside model judgement.
- Record minimal audit metadata, provider/model, source revision IDs, outcome and usage without copying sensitive prompts or full evidence into ordinary logs.
- Add shared firm/provider-wide quotas and distributed rate controls before multi-instance production use; per-process limits do not provide a firm-wide ceiling.
- Review provider retention, training, subprocessors, processing locations, deletion, contractual confidentiality and incident handling before confidential material is transmitted.
- Validate OCR gaps, source revisions, citation accuracy, abstention, denials, contradictory accounts and role revocation with solicitor-labelled synthetic or approved redacted evaluations.

**Production boundary:** the connected project is synthetic infrastructure in `ap-northeast-1`, not an approved Australian production environment. Do not use real client information until residency, backup, hosted malware scanning/quarantine, provider processing, retention, access-control and release requirements are signed off. See [hosted Matter AI operations](MATTER-AI-HOSTED.md), [development handover](DEVELOPMENT-HANDOVER.md) and [backup and restore](operations/BACKUP-AND-RESTORE.md).


## 7. Mobile architecture — planned

Mobile should be another client of the same LegalOS platform, not a separate system.

- Reuse authentication, firm membership, RLS, matter ethical walls, audit and domain services.
- Expose typed, permission-checked server APIs rather than allowing mobile to bypass the web application's controls.
- Use secure device storage and explicit offline-cache rules; do not casually cache confidential matter files.
- Voice input must pass through the same policy and context assembly as typed requests.
- Mobile assistant actions should have the same review and approval gates as desktop.
- Device loss/session revocation and notification privacy are core requirements.
- Hands-free driving mode must minimise distraction and defer consequential actions.

The mobile technology and delivery plan are not yet selected.

## 8. Hosting and deployment direction

Current arrangement:
- GitHub `main` is the code source of truth.
- The Lovable project is connected to the repository.
- The Lovable project has not been verified as publicly published in the latest known workspace snapshot.
- Supabase is the connected backend.

Longer-term intended domain arrangement:
- Marketing website: `legalos.com.au`.
- Application: `app.legalos.com.au`.

Keep the marketing website separate from the authenticated legal application. The generated Supabase browser client is now transformed by a Vite pre-build plugin: builds require `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, reject secret/service-role keys, and fail if the generated client format changes. Local development can explicitly target loopback Supabase with `LEGALOS_LOCAL_DEV=1`. CI verifies the compiled bundle contains the configured target rather than the generated synthetic default. This is a build-time safety boundary only; separate staging/production projects, Australian data residency, secrets management, hosted CI/CD, custom domains and rollback still need to be configured and verified before launch. Do not publish or change paid hosting plans without the owner's approval.

## 9. Scaling and portability

Keep boundaries clear:
- PostgreSQL remains the relational source of truth.
- Binary document storage remains a replaceable subsystem behind a LegalOS-owned interface.
- AI providers remain behind a provider adapter.
- Email, e-signature, payments, accounting and legal research remain integrations with explicit provider contracts.
- Mobile and desktop share the same domain services and authorisation model.

Do not migrate away from Supabase merely because the long-term product may serve larger firms or store many documents. Measure query performance, concurrency, storage, egress, backup needs and contractual requirements first.

## 10. Supabase self-hosting and independence

Supabase is built from open-source components, and its self-hosting path makes it technically possible to operate much of the platform on infrastructure you control. That does not mean a hosted Supabase project can be turned into an independent installation with one click.

A self-hosted LegalOS backend would require:
- Deploying and operating PostgreSQL and the required Supabase services (Auth/GoTrue, REST/PostgREST, Realtime, Storage, Functions/runtime, Studio/management and supporting gateway/pooling services).
- Managing secrets, JWT signing keys, TLS, networking, backups, upgrades, monitoring, logs, scaling and disaster recovery.
- Migrating database schema/data and users/auth configuration carefully.
- Copying document objects and verifying every stored object reference and checksum.
- Reconfiguring application URLs, keys, redirect URLs, webhooks, email, OAuth and external integrations.
- Testing RLS, storage policies, signed URLs, background processing and all auth flows in the new environment.

Supabase's component licences differ (for example, its platform repository is Apache-2.0; several services use MIT or Apache-2.0; PostgreSQL has its own permissive licence). Review the licence of each repository/dependency and any third-party component before redistributing or offering a hosted derivative. Open-source licences do not transfer Supabase's hosted service, trademarks, operational infrastructure or commercial support.

**Practical conclusion:** LegalOS can use Supabase now and retain a credible path to self-hosting or replacing parts later. Keep migrations, Postgres schema, object-storage abstraction and provider integrations under LegalOS control. Do not fork the entire Supabase platform unless a concrete commercial, operational, residency or control requirement justifies taking on the engineering and operations burden.

## 11. Architecture decision records

- [ADR-001: Supabase and enterprise document storage](architecture/ADR-001-supabase-and-enterprise-document-storage.md).

New material architectural decisions should be recorded as numbered ADRs with context, options, decision, consequences, status and review triggers. Do not silently reverse a decision in code without updating its ADR.
