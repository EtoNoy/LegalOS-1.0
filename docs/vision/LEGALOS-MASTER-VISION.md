# LegalOS — Master Product Vision

> **Document status:** Foundational product vision  
> **Purpose:** Preserve the long-term product ambition and guide product decisions.  
> **Repository location:** `docs/vision/LEGALOS-MASTER-VISION.md`  
> **Implementation status:** This document is a product reference only. It is not application code, a technical specification, a delivery commitment, or an instruction to build every capability immediately.

---

## How to use this document

This document records what LegalOS is intended to become. It brings together the original product vision and the expanded vision for LegalOS Intelligence and its connected mobile application.

It is deliberately separate from the running application. It must not be imported by application code, treated as runtime configuration, included in database migrations, or made a dependency of builds or deployments. It exists as a durable reference for product planning and strategic decisions.

The vision is intentionally broader than the current product. A capability described here is not necessarily implemented, production-ready, legally compliant, or scheduled for immediate development.

When planning work:

1. Inspect the existing application and its current capabilities before proposing or building anything.
2. Distinguish what already exists from what is incomplete, needs improvement, or has not yet been started.
3. Use separate product blueprints, technical designs, development plans and issue tracking for implementation detail.
4. Prioritise a reliable, secure and coherent product over attempting to deliver every long-term idea at once.
5. Do not duplicate existing functionality simply because it appears in this vision.
6. Update this master document only when the product's fundamental direction changes or the owner explicitly asks for it to change. Ordinary development should not require editing it.

This is a statement of direction, not a frozen feature checklist. The document should remain stable while the software evolves.

---

# 1. The big picture

Imagine a lawyer opening LegalOS at the beginning of their working day.

They see their matters, upcoming deadlines, tasks, appointments, documents, outstanding invoices and communications. Everything is connected.

They can open a matter and immediately understand its history, access its documents, review correspondence, record time, prepare an invoice and see what needs attention.

They can ask LegalOS Intelligence to prepare a letter using relevant documents, review a contract, summarise a matter, identify missing information or help prepare legal work.

They can use the desktop application for deep, detailed work, or reach for their phone and ask the same assistant a question in ordinary language. They might ask it to find a document, retrieve a fact from a client record, prepare an email draft, record a note or brief them on an upcoming matter.

They do not need to jump between six different applications, repeatedly enter the same information or search through hundreds of folders.

Everything happens within one coherent environment.

**LegalOS is intended to become the central operating system for a modern legal practice:** the place where the firm's information, documents, people, matters, finances, workflows and intelligence come together.

## Who the product should serve

- Sole practitioners.
- Small and medium-sized law firms.
- Growing legal practices.
- Larger firms with multiple teams and practice areas.
- Eventually, firms with more complex administrative, security, governance and compliance requirements.

We should initially build for the needs of real working lawyers and smaller firms, then design the underlying architecture so that LegalOS can scale into larger organisations.

The product should be sophisticated enough for demanding professional work without becoming difficult to understand or operate.

---

# 2. The six pillars of LegalOS

The entire product is organised around six interconnected pillars.

## 01 — Document management

The foundation of the platform. Secure, organised, reliable storage and retrieval of every document associated with a firm, client or matter.

## 02 — Practice and matter management

Manage clients, matters, workflows, deadlines, tasks, correspondence, appointments and the entire lifecycle of legal work.

## 03 — Artificial intelligence

An intelligent assistant that can understand, analyse, draft, research and assist with work across the entire firm.

## 04 — Financial management

Time recording, billing, invoices, payments, trust accounting capabilities, expenses, financial reporting and profitability.

## 05 — Client experience

Client portals, communications, document sharing, intake, updates, transparency and a more professional client experience.

## 06 — Firm operations

Users, teams, permissions, security, customisation, integrations, reporting, automation and administration.

These are not six separate products. They are six parts of one system, sharing the same underlying information, permissions and workflows.

LegalOS Mobile is a connected way to access these pillars, rather than a disconnected seventh data silo. LegalOS Intelligence is the shared intelligence layer that can operate across all of them.

---

# 3. The product, section by section

This section describes the intended capabilities of the LegalOS platform. It is a long-term product direction, not a claim that every capability is already available.

## A. Dashboard — The firm's command centre

The dashboard should give a lawyer an immediate understanding of their practice.

### Core capabilities

- Upcoming appointments and court dates.
- Tasks due and overdue.
- Recently accessed matters.
- Recent documents and activity.
- Outstanding invoices and payments.
- Time recorded and billable hours.
- Important client communications.
- Notifications and reminders.
- Firm-wide operational statistics.

### Intelligence capabilities

- Daily briefing: what needs attention today.
- Identify matters that have gone inactive.
- Flag upcoming deadlines and missing information.
- Identify invoices that need follow-up.
- Summarise recent activity across the firm.
- Suggest priorities based on deadlines and outstanding work.

The dashboard should become a genuinely useful starting point, not just a collection of decorative statistics.

## B. Documents — The heart of LegalOS

Document management is one of the most important foundations of the entire product.

Lawyers work with enormous amounts of information. If that information is disorganised, difficult to retrieve, insecure or unreliable, the rest of the software suffers.

The Document Centre should ultimately provide the following.

### Storage and organisation

- Firm-wide document library.
- Client and matter-specific filing.
- Customisable folder structures.
- Document categories and subcategories.
- Tags and metadata.
- Bulk upload and filing.
- Drag-and-drop uploads.
- Large-file support.
- Document previews.
- Search across document contents.

### Document lifecycle

- Version history.
- Document comparisons.
- Check-in and check-out where appropriate.
- Document locking.
- Restore previous versions.
- Secure deletion and retention policies.
- Upload and download history.
- Sharing permissions.

### Advanced capabilities

- OCR for scanned documents.
- Automatic document classification.
- Full-text indexing.
- Duplicate detection.
- Automatic metadata extraction.
- Secure document sharing.
- AI-powered semantic search.

**The ultimate goal:** a lawyer should be able to find virtually any document they need, quickly and reliably, even if they do not remember its filename or exact location.

AI should make the Document Centre more intelligent, but it must never compromise the security, confidentiality or integrity of the underlying files. Document preservation, access control, version history and recoverability remain fundamental.

## C. Clients and contacts

LegalOS should maintain a complete record of every client and relevant contact.

This includes:

- Individuals and organisations.
- Contact details and communication preferences.
- Client identification information.
- Related matters.
- Associated documents.
- Communication history.
- Notes and instructions.
- Billing information.
- Client onboarding.
- Conflict-checking information.
- Relationship history.

### Intelligence opportunities

- Summarise a client's history.
- Prepare client communications.
- Extract contact information from uploaded documents.
- Identify missing onboarding information.
- Prepare an initial client briefing.
- Identify potential inconsistencies in client information for review.
- Answer factual questions from authorised client records, with a clear indication of the source record.

## D. Matters — The central workspace for legal work

A matter should function as a complete workspace for everything associated with a particular legal engagement.

It should connect:

- Client and other parties.
- Matter details and status.
- Documents.
- Correspondence.
- Notes.
- Tasks and deadlines.
- Appointments.
- Time entries.
- Invoices and payments.
- Important events and chronology.
- Related matters.
- AI-generated summaries and analysis.

Each matter should have its own intelligent context, with AI able to retrieve relevant information from that matter subject to the user's permissions and any applicable ethical walls.

A lawyer should be able to ask:

- What has happened in this matter?
- What are we waiting on?
- What did the other solicitor say about the settlement?
- What documents are still outstanding?
- What work has been completed?
- What should happen next?
- What information do we have recorded about a particular client or related person?

The AI should provide references to underlying documents and records so that lawyers can check where its answers came from.

## E. Tasks, calendars and workflow management

This section should manage the work that needs to be completed.

### Capabilities

- Personal and team tasks.
- Matter-linked tasks.
- Recurring tasks.
- Deadlines and reminders.
- Calendar management.
- Appointments and meetings.
- Court dates.
- Task dependencies.
- Task assignment.
- Workflow templates.
- Notifications.
- Time tracking.

### Intelligence opportunities

- Convert natural-language instructions into tasks.
- Suggest task lists based on matter types.
- Extract potential deadlines from correspondence.
- Identify overdue tasks.
- Prepare matter-specific checklists.
- Summarise the day's outstanding work.

A particularly useful interaction is Quick Add: a lawyer should be able to create tasks, appointments, time entries, invoices and other records without navigating through multiple pages. Quick Add should remain a consistent, fast way to perform common actions throughout the product.

## F. Billing and financial management

This should become a comprehensive financial workspace.

### Core capabilities

- Time recording.
- Billable and non-billable time.
- Fee schedules.
- Billing rates.
- Draft invoices.
- Invoice approval and issuing.
- Tax and currency settings.
- Payment recording.
- Outstanding balances.
- Expenses and disbursements.
- Credit notes.
- Financial reporting.
- Revenue and profitability analytics.

### Intelligence opportunities

- Identify unbilled time.
- Draft invoice descriptions from time entries.
- Identify overdue accounts.
- Prepare payment reminders.
- Analyse matter profitability.
- Identify unusual billing patterns.
- Produce financial summaries.

**Trust accounting requires special treatment.** It needs properly designed, jurisdiction-aware financial controls, reconciliation and audit trails. It must not be treated as an ordinary invoice feature or assumed compliant simply because ordinary billing works.

## G. Communications

LegalOS should eventually centralise communications associated with clients and matters.

Potential capabilities include:

- Email integration.
- Matter-linked correspondence.
- Internal notes.
- Client messages.
- Communication templates.
- Attachments.
- Communication history.
- Follow-up reminders.

### Intelligence opportunities

- Draft email responses.
- Summarise long email threads.
- Identify action items.
- Suggest matter associations.
- Prepare correspondence using the matter's history.
- Convert relevant messages into tasks.

Correspondence should be connected to the document system. An important email should be easy to preserve in the appropriate matter, with its attachments and context.

## H. Client portal

This is how LegalOS can improve the experience beyond the law firm itself.

Clients could have a secure portal where they can:

- View matter updates.
- Upload requested documents.
- Download shared documents.
- Complete onboarding forms.
- View invoices.
- Make payments.
- Communicate with their solicitor.
- See outstanding requests.
- Review relevant appointments.

The law firm controls what the client can see.

This is also a potential competitive advantage: clients receive a more transparent, organised and professional experience without the lawyer having to manually communicate every minor update.

## I. Settings, administration and firm management

This is the control centre for the organisation.

The settings architecture should cover:

- Firm profile and branding.
- Users and teams.
- Roles and permissions.
- Security and authentication.
- Ethical walls.
- Document filing defaults.
- Billing and tax configuration.
- Templates and precedents.
- Notifications.
- Calendar preferences.
- Custom fields.
- Workflow configuration.
- Integrations.
- AI configuration and policies.
- Audit logs.
- Data retention and export.
- Subscription and usage management.

The firm should be able to configure LegalOS to suit its own operations without needing developers to make every adjustment. Customisation must remain understandable, governed and maintainable.

---

# 4. The AI vision — LegalOS Intelligence

**A major product differentiator.**

AI should not be a single page with a chat box. It should be an intelligence layer available throughout the software, with a consistent assistant experience and specialised capabilities for different kinds of legal and operational work.

Its identity is:

# LegalOS Intelligence

Think of it as an intelligent assistant that works across the entire practice. It understands the user's request, retrieves authorised context, uses the appropriate capabilities and helps the lawyer complete work without repeatedly moving between disconnected tools.

## 4.1 Legal Drafting Studio

This should be one of the flagship features.

A dedicated legal writing environment where lawyers can create, edit, review and refine legal work.

### Document creation

- Letters of demand.
- Correspondence to other solicitors.
- Client advice letters.
- Legal memoranda.
- Court submissions.
- Affidavit drafts.
- Contracts.
- Agreements.
- Settlement proposals.
- Deeds.
- Notices.
- Internal legal documents.

### Drafting workflow

The AI should be able to:

1. Understand the requested document and its purpose.
2. Retrieve relevant matter information, subject to access permissions.
3. Review relevant source documents and precedents.
4. Ask for missing information rather than silently inventing facts.
5. Produce an initial draft.
6. Explain important drafting decisions.
7. Identify assumptions, uncertainties and unresolved issues.
8. Allow the lawyer to revise the document conversationally.
9. Produce an editable document in the LegalOS writing environment.
10. Save the lawyer-approved version into the correct matter, with appropriate version history.

The writing environment matters. It should feel like a serious professional word processor, not a chatbot that simply outputs text.

It should support firm templates, letterheads, preferred drafting styles, document formatting and the firm's approved precedents.

## 4.2 Matter AI

An assistant that understands an individual matter.

The lawyer can ask questions about the matter and receive answers grounded in its records.

For example:

"Give me a comprehensive summary of this matter, including the history, parties, key correspondence, outstanding issues and next steps."

It could generate:

- Matter summaries.
- Chronologies.
- Issue lists.
- Document summaries.
- Outstanding information reports.
- Client instruction summaries.
- Preparation notes.
- Relevant source references.

Matter AI should distinguish facts recorded in the system from interpretations, assumptions and suggestions.

## 4.3 Legal Research Assistant

This is potentially a very substantial feature.

The AI could help lawyers:

- Research legal questions.
- Identify potentially relevant legislation.
- Find relevant judgments.
- Summarise cases.
- Compare legal principles.
- Identify conflicting authorities.
- Prepare research memoranda.
- Generate properly referenced research notes.

It needs access to reliable, current legal sources.

We should investigate authoritative Australian legislation and case-law sources, and commercial legal research integrations where necessary. We must not pretend that a general-purpose language model has access to a complete or current legal database.

Every legal authority cited should be traceable to an actual source, with the relevant passage available for inspection. Citation existence, currency, treatment and jurisdictional relevance must be checked wherever the product claims to verify them.

## 4.4 Document Intelligence

This operates throughout the Document Centre.

When a lawyer uploads a document, LegalOS could:

- Identify what kind of document it is.
- Extract names, dates and amounts.
- Generate a summary.
- Identify the parties.
- Suggest a filing location.
- Identify related matters.
- Extract potential obligations and deadlines.
- Make the contents searchable.
- Highlight unusual or important clauses.

The lawyer remains in control of filing and important decisions. Automated extraction and classification must be reviewable and must not silently alter original documents.

## 4.5 Contract and document review

A lawyer uploads a contract and asks LegalOS to:

- Summarise the agreement.
- Identify important clauses.
- Identify potentially problematic provisions.
- Compare it against a firm precedent.
- Identify missing provisions.
- Explain obligations and risks.
- Produce a proposed amendment list.
- Compare two versions of the same agreement.

It could create a structured review report with references to the relevant clauses and source passages.

## 4.6 AI workflows and automation

This is where LegalOS starts becoming proactive.

Examples:

- A new client is created → AI assists with onboarding and identifying missing information.
- A document is uploaded → AI extracts information and suggests classification.
- A court notice is uploaded → AI identifies possible dates and creates proposed calendar entries.
- A client sends a long email → AI summarises it and suggests tasks.
- A matter becomes inactive → AI flags it for attention.
- An invoice becomes overdue → AI prepares a follow-up.
- A lawyer finishes a meeting → AI turns notes into a draft attendance note and suggested tasks.

These should be configurable workflows, with appropriate human approval before consequential actions.

## 4.7 Firm Intelligence

A more advanced capability.

The AI could analyse authorised, appropriately scoped and aggregated information across the firm and answer questions such as:

- Which matters are consuming the most time?
- Which clients have outstanding invoices?
- How much unbilled work is recorded?
- Which matters have not received attention recently?
- Which practice areas generate the most revenue?
- What administrative bottlenecks are emerging?

This could turn LegalOS into a genuine management intelligence system. Access to firm-wide information must be governed by roles and permissions; not every user should be able to query every firm's operational data.

## 4.8 One assistant, available everywhere

The same LegalOS Intelligence assistant should be available throughout the desktop application and the mobile application.

It should not be necessary to use one AI for desktop work and a separate, disconnected AI for mobile work.

A lawyer should be able to begin a conversation on desktop, continue it on mobile, and access the same authorised matter context and relevant conversation history. The experience should be consistent while adapting its interface to the device.

The assistant should understand the current context when appropriate. For example, when a lawyer is viewing a matter, a question such as "What happened last week?" should naturally refer to that matter, while still allowing the user to specify another matter or client.

It should support both direct questions and multi-step conversational work:

- "Find the latest letter."
- "Summarise it."
- "Draft a response."
- "Make it more formal."
- "Save it as a draft in this matter."

The lawyer should not need to repeatedly explain the context or manually transfer information between separate tools.

---

# 5. LegalOS Mobile — The law firm in your pocket

LegalOS should have a dedicated mobile application alongside the desktop platform.

This is not merely a smaller version of the desktop interface. It is a fully connected mobile companion that gives lawyers practical access to their firm and an intelligent assistant through natural language, voice and mobile-first workflows.

The mobile application should make it possible to interact with LegalOS while away from the desk: between appointments, travelling, at court, working remotely or simply needing a quick answer without opening a computer.

## 5.1 A conversational mobile assistant

The central mobile experience should be a familiar, simple AI chat interface, with text and voice interaction.

A lawyer should be able to open the application and ask for almost anything they are authorised to access in LegalOS.

Examples:

- "Find the latest letter from James Wilson."
- "What is the mother's name recorded for the client in the Thompson matter?"
- "Show me the documents I haven't reviewed yet."
- "Draft an email to Sarah explaining that we need another week."
- "What happened in the Thompson matter this week?"
- "How much outstanding money does this client owe us?"
- "Remind me to call Michael tomorrow morning."
- "Create a new matter for this client."
- "Summarise the latest correspondence."
- "Record 45 minutes on the Thompson matter for reviewing the contract."

The assistant should retrieve information from the actual LegalOS records, not guess or substitute general model knowledge for the firm's records.

When answering factual questions, it should identify the source record where practical. If information is not recorded, ambiguous or contradictory, it should say so rather than invent an answer.

## 5.2 Four levels of assistant capability

The assistant should support four progressively more capable forms of interaction.

### 1. Retrieve

Find and present information the user is authorised to access.

Examples:
- Find a client record.
- Retrieve a contact detail.
- Locate a document.
- Show an invoice.
- Find an appointment or deadline.

### 2. Understand

Analyse information and explain it.

Examples:
- Summarise a matter.
- Explain a document.
- Identify outstanding tasks.
- Summarise correspondence.
- Prepare a briefing.

### 3. Prepare

Create work for the lawyer to review.

Examples:
- Draft an email.
- Prepare a letter.
- Create a legal document draft.
- Prepare a time entry.
- Draft a client update.
- Prepare a payment reminder.

### 4. Execute

Perform authorised actions in LegalOS.

Examples:
- Create a task.
- Record time.
- Save a note.
- Create a draft document.
- Add a reminder.
- File an approved document in a matter.

The assistant should make clear what it is proposing to do and what it has actually completed. Actions that communicate externally, create legal or financial commitments, delete information or otherwise have significant consequences must require the appropriate review and explicit approval.

## 5.3 Voice-first interaction

Voice should be a first-class mobile capability, not an afterthought.

A lawyer should be able to speak naturally rather than navigate multiple screens or type lengthy instructions.

Examples:

**Finding information**

"What's the phone number for the client in the Anderson matter?"

The assistant checks the actual client record and responds.

**Drafting**

"Write an email to the other solicitor confirming we received their correspondence and will respond by Friday."

The assistant prepares a draft using the matter's authorised information and the firm's preferred correspondence style.

**Recording work**

"Record 45 minutes on the Thompson matter for reviewing the contract."

The assistant prepares a time entry for confirmation.

**Managing work**

"Remind me to follow up with James next Tuesday."

The assistant prepares the reminder and confirms the relevant details.

**Understanding matters**

"Give me a quick briefing on everything that has happened in this matter over the past month."

The assistant retrieves relevant records and prepares a summary with source references.

## 5.4 Conversational continuity

The assistant should maintain appropriate context during a conversation.

A lawyer should be able to say:

1. "Open the latest letter."
2. "Now draft a response."
3. "Make it more formal."
4. "Save that as a draft in the matter."

The assistant should understand the continuing task and avoid asking the lawyer to repeat information unnecessarily.

Conversation context must not override access permissions. A user changing matters, firms or accounts must not inherit information they are not authorised to access.

## 5.5 Mobile Document Centre

The mobile application should provide meaningful document management, not just a chat interface.

Lawyers should be able to:

- Open any document they are authorised to access in LegalOS.
- Search document contents.
- Preview PDFs and supported office documents.
- Scan physical documents using the phone camera.
- Upload photographs and attachments directly to a matter.
- Dictate notes and save them to a matter.
- Review documents awaiting attention.
- Receive notifications when important documents arrive.
- Share authorised documents securely.
- Access document versions and relevant metadata.

The mobile application must use the same underlying document storage, access controls and document records as desktop LegalOS. It must not create a duplicate or inconsistent document library.

## 5.6 Mobile matter and practice management

The mobile application should provide convenient access to common practice-management tasks.

Potential capabilities include:

- View clients and contacts.
- Open matter summaries and histories.
- View tasks and deadlines.
- Review calendars and appointments.
- Record time.
- Create notes.
- Create reminders.
- Review invoices and payment status.
- View relevant communications.
- Receive approval requests.
- Perform appropriate Quick Add actions.

The interface should prioritise the actions lawyers need while away from their desks, rather than attempting to reproduce every desktop screen at a smaller size.

## 5.7 Driving and hands-free mode

A dedicated simplified voice experience could be particularly useful for lawyers travelling between court, appointments and the office.

Potential capabilities:

- Large, simple voice controls.
- Spoken matter summaries and briefings.
- Dictation of notes and instructions.
- Voice-created reminders.
- Time-entry preparation.
- Queuing drafts and tasks for later review.
- Hands-free access to selected information.

The design must not encourage unsafe interaction while driving. It must respect applicable hands-free laws and minimise visual and cognitive distraction. Sensitive information should not be spoken aloud by default in public or other unsuitable environments. Consequential actions should be deferred until the lawyer can safely review and approve them.

## 5.8 Notifications and proactive mobile assistance

The mobile application should deliver useful, controlled notifications, including:

- Upcoming appointments and deadlines.
- Important matter activity.
- Newly received documents.
- Tasks assigned to the user.
- Approval requests.
- Client messages.
- Relevant workflow results.
- Important security events.

Notifications should respect user preferences, firm policies, device security and confidentiality. Sensitive client information should not be exposed in lock-screen previews by default.

## 5.9 Shared desktop and mobile experience

Desktop and mobile are two interfaces to the same LegalOS platform.

They should share:

- User accounts and authentication.
- Firm membership and roles.
- Matter access and ethical walls.
- Client and contact records.
- Document storage and versions.
- Tasks, calendars and time entries.
- Billing records.
- AI infrastructure and permissions.
- Relevant conversation context.
- Notifications and activity history.

A change made on desktop should become available on mobile, and vice versa, subject to reliable synchronisation and permissions.

The mobile application should not become a second product with separate data, duplicated business logic or weaker security.

---

# 6. One AI, multiple models

LegalOS should avoid being locked into one AI provider.

Instead, it should use a provider-independent AI architecture.

**LegalOS Intelligence Engine** provides the shared interface, central permissions, context management, model routing, usage controls and auditability.

Potential providers and services include:

- **OpenAI:** drafting, reasoning and document analysis.
- **Anthropic:** long-context document analysis and writing.
- **Other providers:** alternative models and specialised tasks.
- **Legal data sources:** legislation, judgments and verified authorities.
- **Supabase and LegalOS data:** authorised documents, matter records, user permissions and audit history.

We should choose the appropriate model for each job rather than use the most expensive model for everything.

For example:

- Simple classification could use a cheaper model.
- A complex legal document could use a more capable reasoning model.
- Document embeddings could use an embedding model.
- Legal research could combine an AI model with authoritative source retrieval.

The lawyer should not need to understand any of this. They should simply have a reliable product.

**A critical technical rule:** AI must never bypass LegalOS permissions. The retrieval layer must enforce firm membership, matter access and ethical walls before supplying information to any model.

Providers must be evaluated on contractual confidentiality, data retention, training policies, processing locations and security before confidential legal information is sent to them. Appropriate contractual, technical and organisational safeguards must be in place.

The same central AI services should power desktop and mobile experiences. The mobile app should not implement its own weaker or separate AI security model.

---

# 7. The features that make LegalOS feel like one product

Individual features are important, but the real competitive advantage will come from how they work together.

## 7.1 Quick Add — Instant actions from anywhere

Quick Add should become one of the defining interaction patterns of LegalOS.

Instead of navigating through different sections, a lawyer can quickly create:

- Clients and contacts.
- Matters.
- Tasks.
- Appointments.
- Time entries.
- Invoices.
- Expenses.
- Notes.
- Documents.
- Correspondence.
- Follow-up reminders.

It should be available wherever it makes sense in the desktop application and through appropriate mobile actions.

Eventually, it should support natural-language creation:

"Record 45 minutes against the Smith matter for reviewing the contract and preparing correspondence."

LegalOS would interpret the instruction, populate the fields and ask for confirmation where necessary.

## 7.2 Global Search

A universal search system that searches across the entire platform.

A lawyer could search for:

- A client.
- A matter.
- A document.
- A person mentioned in a document.
- An invoice.
- A task.
- A correspondence record.

It should support both traditional search and AI-powered semantic search, while returning only results the user is authorised to access.

## 7.3 Notifications and activity

A central notification system that keeps users informed about:

- Assignments.
- Deadlines.
- Document changes.
- Client messages.
- Invoice payments.
- Approval requests.
- Matter updates.
- AI workflow results.

The activity history should make it possible to understand what happened, when it happened and who performed the action.

## 7.4 Customisation

Every firm works differently.

LegalOS should eventually allow firms to customise:

- Dashboard layouts.
- Matter fields.
- Document categories.
- Folder structures.
- Task templates.
- Workflow templates.
- Invoice templates.
- Document templates.
- Notification preferences.
- AI instructions and preferred drafting styles.

The goal is to make the software adaptable without making it inconsistent or difficult to maintain.

## 7.5 Integrations

LegalOS should not force lawyers to abandon every other tool they already use.

Potential integrations include:

| Integration | Purpose |
|---|---|
| Microsoft 365 | Word, Outlook, email and calendars |
| Google Workspace | Gmail, Drive and Calendar |
| Electronic signatures | Signing and execution |
| Payment providers | Online invoice payments |
| Accounting software | Financial reconciliation |
| Cloud storage | Controlled external file access |
| Legal research databases | Authoritative legal research |
| Email delivery | Notifications and client communication |
| Mobile operating systems | Secure notifications, camera, scanning and device capabilities |

We should prioritise integrations that eliminate duplicate work and genuinely improve the experience.

---

# 8. Security, reliability and infrastructure

This is not an area where we should cut corners.

A legal practice-management platform handles some of the most sensitive information a business can possess. LegalOS must be built around security and reliability from the beginning.

The intended technology responsibilities are:

| Technology | Responsibility |
|---|---|
| GitHub | Source code and version control |
| Lovable | Application hosting and deployment where appropriate |
| Supabase | Database, authentication, storage and backend services |
| AI providers | Language models and intelligence services |
| LegalOS | Application and business logic connecting everything |
| Mobile application | Secure mobile interface to the shared LegalOS platform |

## Security requirements

- Strong authentication.
- Multi-factor authentication.
- Firm-level data isolation.
- Matter-level access permissions.
- Ethical walls.
- Row-level security.
- Secure document storage.
- Encryption in transit and at rest.
- Secure file access and signed URLs.
- Audit logging.
- Backup and recovery.
- Session and device management.
- Protection against unauthorised data extraction.
- Secure AI processing and retrieval.
- Appropriate mobile device and session controls.
- Safe handling of local caches, downloaded files and notifications.
- Provider-specific AI confidentiality and retention controls.

## Reliability requirements

- Robust upload and download handling.
- Large document support.
- Resumable uploads where appropriate.
- Document integrity checks.
- Reliable versioning.
- Background processing.
- Error recovery.
- Monitoring and alerting.
- Automated testing.
- Database migration discipline.
- Disaster recovery procedures.
- Reliable desktop and mobile synchronisation.
- Clear handling of offline or interrupted mobile operations.

We should distinguish between ordinary application availability and document durability. A firm must be able to trust that its documents will not disappear because of a failed upload, bad migration or application error.

Mobile access must not weaken security. A phone is another access point to the same sensitive information and must use the same firm, matter and ethical-wall permissions. Lost-device handling, session revocation and appropriate local-data protections are important.

**The principle: LegalOS must be dependable before it can be intelligent.**

---

# 9. The user experience and design philosophy

LegalOS should feel like premium professional software.

Not a generic CRM. Not an old-fashioned legal database. Not a cluttered administration application.

It should feel modern, powerful, calm and deliberate.

## Design principles

### 1. Clarity

The user should always understand where they are, what they are looking at and what they can do.

### 2. Efficiency

Common actions should be quick. Quick Add, keyboard shortcuts, contextual actions and intelligent defaults should reduce unnecessary navigation.

### 3. Consistency

The same design language should be used across every section and device.

### 4. Depth without clutter

Advanced options should exist, but should not overwhelm users who do not need them.

### 5. Personalisation

Users should be able to make their workspace comfortable and productive.

### 6. Professionalism

The design should be appropriate for lawyers handling high-value, confidential and consequential work.

### 7. Device-appropriate experiences

Desktop should support detailed work and complex workflows. Mobile should make essential information and common actions accessible quickly, with excellent voice and conversational interaction.

The two interfaces should feel like parts of the same product, not competing designs.

We would rather have 20 excellent features that work beautifully than 100 features that are frustrating to use.

---

# 10. The commercial vision

There are two major commercial components within the larger opportunity:

1. The LegalOS practice-management platform.
2. LegalOS Intelligence, the integrated AI capability.

LegalOS Mobile extends the value of both by making the platform accessible wherever the lawyer works.

The combined product could be substantially more attractive than any component separately.

## Potential subscription structure

These are proposed commercial packages, not researched market prices or final pricing decisions.

### LegalOS Essential

For sole practitioners and smaller practices.

- Client and matter management.
- Document Centre.
- Tasks and calendars.
- Basic billing.
- Core security and administration.
- Essential mobile access.

### LegalOS Professional

For established and growing firms.

- Everything in Essential.
- Advanced document management.
- Advanced billing and reporting.
- Team workflows.
- Client portal.
- Expanded automation.
- Expanded LegalOS Intelligence capabilities.
- Full mobile assistant capabilities appropriate to the plan.

### LegalOS Enterprise

For larger and more complex organisations.

- Everything in Professional.
- Advanced permissions and governance.
- Custom integrations.
- Advanced audit and administration.
- Organisation-wide analytics.
- Configurable AI governance.
- Enterprise support and deployment options.
- Advanced mobile administration and controls.

## AI as a commercial opportunity

We could include a reasonable amount of AI usage in subscriptions and offer additional usage tiers or add-ons for heavier users.

For example:

- Basic AI assistance included.
- Advanced drafting and matter analysis in a higher tier.
- Larger AI usage allowances for firms with heavier workloads.
- Optional specialised legal research integrations.

We should avoid charging separately for every small AI action. That would make the product frustrating.

Instead, pricing should be predictable and transparent, with sensible usage limits and clear controls.

## Why firms might pay for LegalOS

The proposition is not simply that we have AI.

It is that LegalOS can reduce the number of separate systems a firm needs, reduce administrative work, improve document organisation, improve the client experience and help lawyers complete legal work more efficiently.

The mobile assistant adds another dimension: lawyers can access and work with their practice without being tied to their desks.

AI is a major selling point, but the entire platform has to justify the subscription.

---

# 11. The Australian market first, international expansion later

LegalOS should initially be built around Australian legal practices.

That gives us a defined starting market and an opportunity to test the software with actual Australian lawyers.

Important Australian-specific capabilities include:

- Australian legal terminology.
- Australian dollars and GST.
- Australian date and address formats.
- State and territory jurisdiction settings.
- Australian legal document templates.
- Relevant court and tribunal workflows.
- Australian legislation and case-law integrations.
- Appropriate trust accounting capabilities.
- Australian legal professional obligations.

Later, the architecture could support other jurisdictions through configurable legal frameworks, document templates, currencies, tax rules and legal research sources.

We should not try to support every country from day one.

---

# 12. What makes LegalOS different?

There are already established legal practice-management products. Building another client and matter database is not enough to compete.

We see several potential differentiators:

| Differentiator | Our ambition |
|---|---|
| Integrated AI | AI works throughout the software, not just in a separate chat window |
| Intelligent documents | Documents are organised, searchable, connected and understood |
| Unified workflows | The entire practice operates from one connected environment |
| Excellent experience | Modern, fast, intuitive and genuinely pleasant to use |
| Adaptability | Firms can configure the software to their actual operations |
| Connected mobile experience | The entire practice and its intelligence are accessible through a secure mobile companion |
| Contextual assistance | The assistant understands authorised firm, client, matter and document context |

The strongest differentiation would be the combination.

## Example: From fragmented work to one connected workflow

A solicitor receives an email containing a settlement proposal.

In a fragmented system, they might:

1. Read the email.
2. Save the attachment.
3. Find the correct matter folder.
4. Upload the document.
5. Open a separate AI tool.
6. Explain the matter.
7. Upload relevant documents.
8. Ask for a summary.
9. Copy the draft into Word.
10. Save the result back into the matter.

In LegalOS, the goal would be:

1. The email is associated with the correct matter.
2. The document is preserved in the Document Centre.
3. LegalOS Intelligence analyses the proposal using authorised matter context.
4. The solicitor asks for a response.
5. Drafting Studio prepares an editable draft.
6. The solicitor reviews and approves it.
7. The final document is saved into the matter.

The solicitor could also do this from the mobile application: ask for the document, review the summary, dictate instructions and prepare a draft for later approval.

That is the connected experience we should aim for.

---

# 13. The long-term vision — LegalOS becomes proactive

There is an even bigger opportunity beyond helping lawyers operate the software.

Eventually, LegalOS should be able to identify things that need attention before the lawyer even asks.

Imagine opening the application and seeing:

## LegalOS Intelligence — Your practice briefing

**Matters requiring attention**

Three matters have outstanding tasks past their due dates. Suggested next actions are available for review.

**Document review**

Two newly uploaded documents have been classified. One contains a potential deadline that needs confirmation.

**Financial overview**

Four invoices are overdue. Draft payment reminders are available for review.

**Suggested improvement**

A matter has substantial unbilled time. Review the recorded entries and prepare a draft invoice.

This is an illustrative future experience. Suggested actions must respect user permissions and require approval where appropriate.

The AI could monitor authorised events, identify patterns, prepare recommendations and help users act.

## Proactive mobile intelligence

The same assistance should reach lawyers on their phones, in a controlled and useful way.

Examples:

**Morning briefing**

"Good morning. You have four appointments today, two documents awaiting review, and three outstanding tasks."

**Matter awareness**

"A new document was uploaded to the Thompson matter. It appears to relate to the settlement discussions."

**Financial awareness**

"You have 6.5 hours of unbilled work recorded across three matters."

**Follow-up awareness**

"Two clients have not responded to correspondence sent last week."

**Preparation**

"Your appointment with James is tomorrow. I've prepared a briefing based on his matter history and the latest correspondence."

The user should control which briefings and notifications they receive, when they receive them and how much sensitive information is displayed.

This is the difference between software that simply stores information and software that actively helps run a business.

---

# 14. How the vision should be developed

We should not try to build everything simultaneously. We need a deliberate development strategy that creates a strong product without repeatedly rebuilding existing functionality.

The stages below describe a broad strategic sequence. They are not a rigid schedule, and they do not mean that every capability in an earlier stage must be rebuilt from scratch.

## Stage 1 — Complete and strengthen the core operating system

**Foundation**

- Finish and refine the existing Document Centre.
- Improve matter and client workflows.
- Complete settings and firm administration.
- Improve billing, time recording and financial workflows.
- Refine Quick Add.
- Improve global navigation and search.
- Ensure all existing features work together consistently.
- Strengthen security, reliability and operational foundations.

This is not about recreating features that already exist. We inspect what has been built, test it and improve gaps.

## Stage 2 — Build the LegalOS AI foundation

- Establish the central AI service.
- Connect and evaluate AI providers.
- Implement secure context retrieval.
- Integrate document intelligence.
- Introduce semantic search.
- Build AI usage and cost controls.
- Implement audit and permission controls.
- Establish provider confidentiality and data-handling safeguards.

This creates the infrastructure needed for subsequent AI features across desktop and mobile.

## Stage 3 — Develop LegalOS Intelligence

- AI assistant.
- Matter AI.
- Document summaries.
- Legal Drafting Studio.
- Document review.
- Correspondence drafting.
- Matter chronologies.
- AI-powered Quick Add.
- Workflow automation.
- Source-grounded answers and citations.
- Conversation continuity across supported interfaces.

This is where LegalOS starts becoming substantially more intelligent.

## Stage 4 — Build the connected mobile experience

- Establish the shared mobile authentication and API architecture.
- Develop the iOS and Android application.
- Implement secure chat and voice interaction with LegalOS Intelligence.
- Connect mobile document retrieval and preview.
- Add matter, client, task, calendar and time-recording workflows.
- Implement scanning, uploads and dictated notes.
- Add controlled notifications and briefings.
- Introduce hands-free capabilities where safe and appropriate.
- Test synchronisation, permissions, device security and recovery.

The mobile application should use the same underlying LegalOS platform rather than create a separate system.

## Stage 5 — Advanced legal capabilities and commercial scale

- Legal research integrations.
- Citation verification.
- Contract analysis.
- Advanced document comparison.
- Legal precedent library.
- Client portal.
- Advanced reporting.
- Firm intelligence.
- Subscription and usage management.
- Onboarding and migration tools.
- Advanced integrations.
- Performance optimisation.
- Security assessments.
- Backup and disaster recovery testing.
- Multi-firm production testing.
- Documentation and customer support.
- Public launch.

The sequence can be adapted as the product develops. Security, quality and customer feedback should influence priorities throughout every stage.

---

# 15. Principles that must never be compromised

There are fundamental product requirements that must remain true as LegalOS grows.

**Security over convenience.** Never expose one firm's or matter's information to another user who is not authorised to access it.

**Accuracy over impressive AI demonstrations.** An AI that produces a convincing but incorrect legal document is worse than one that admits it does not know.

**Human professional responsibility.** AI prepares and assists; lawyers exercise independent judgment, verify work and approve consequential actions.

**Confidentiality by design.** Client information must be protected throughout storage, retrieval, AI processing, mobile access, integrations and communications.

**Reliability over feature count.** A document-management system must preserve documents reliably. A billing system must handle financial records correctly.

**Integration over fragmentation.** Features should share information and work together rather than become isolated mini-applications.

**One platform, multiple interfaces.** Desktop and mobile should use the same underlying records, permissions, workflows and intelligence services.

**Transparency and traceability.** Important AI answers should be grounded in accessible sources. Important actions should be recorded and reviewable.

**Appropriate human approval.** The system must distinguish retrieving information, preparing drafts and taking consequential actions.

**Continuous improvement.** Existing features should be maintained and improved as the platform expands. New features should not be built at the expense of the reliability of existing ones.

These principles are especially important in legal practice. Applicable professional obligations, confidentiality requirements and jurisdiction-specific rules must guide implementation.

---

# 16. What LegalOS should ultimately become

LegalOS should be treated as the foundation of a long-term software company, not simply a project that produces a website with a collection of features.

The opportunity is to create a platform that lawyers genuinely enjoy using, rely on every day and would find difficult to replace.

A lawyer should be able to run almost their entire practice through LegalOS.

They should be able to manage their clients, organise their documents, handle matters, communicate, bill, track their time, manage their team and complete legal work.

They should be able to do detailed work from their desktop and access their practice from their phone.

And increasingly, they should have an intelligent assistant that helps them do all of it — an assistant that understands the firm's authorised information, can retrieve what they need, helps prepare legal work, performs approved actions and proactively identifies things that need attention.

The ultimate experience is not simply a law firm using software with an AI chatbot attached.

It is a law firm operating through one connected platform, with intelligence woven throughout its work.

---

# LegalOS

## The operating system for modern legal practice.

**One platform. Every matter. Every document. Every workflow. Intelligent assistance throughout.**

### Our mission

To make running a legal practice simpler, more organised, more intelligent and more efficient through beautifully designed software and deeply integrated artificial intelligence.

### Our ambition

To become the central technology platform through which modern law firms manage their operations and perform their legal work — on desktop and mobile, with intelligent assistance available wherever they work.

---

## Document governance

This file is the preserved **LegalOS Master Vision**.

- It is a reference document, not executable software.
- It must not be imported into application code or runtime configuration.
- It must not be used as a database migration or deployment input.
- Changes to the application do not require changes to this document.
- Implementation plans, technical specifications, status reports and task tracking belong in their own documents and systems.
- This document should only be revised when the product owner explicitly requests a change to the master vision.

**End of master vision.**
