# LegalOS Intelligent Awareness Engine

**Status:** Product and technical design specification  
**Last reviewed:** 21 December 2026  
**Scope:** Deterministic awareness, temporal requirement management and Court Preparation Intelligence  
**Related documents:** [Development Roadmap](DEVELOPMENT-ROADMAP.md), [Architecture](ARCHITECTURE.md), [Product Blueprint](PRODUCT-BLUEPRINT.md)

## 1. Purpose

The Awareness Engine is the shared LegalOS capability for understanding what is happening across a firm's authorised records, identifying what may need to happen next, and helping the lawyer resolve issues without manually maintaining every checklist and reminder.

It is not another task manager, a collection of AI chat widgets or a single matter-completeness score.

Its defining responsibility is to understand **what is relevant, what is known, what is progressing, what is waiting, when action is appropriate and why something deserves attention**.

The engine must be proactive without being intrusive, explainable without being simplistic, and useful without generating extra administration.

## 2. Product principles

1. **Context before completeness.** An empty field is not proof that information is missing. It may be unknown, not yet requested, not applicable, awaiting confirmation or recorded elsewhere.
2. **Applicability before attention.** A requirement should not be surfaced as an issue until it is established as applicable or a lawyer is asked to assess its applicability.
3. **Time before urgency.** The system must distinguish a genuine deadline from an expected response, follow-up date and reassessment date.
4. **Events before static checklists.** Matter changes should activate, revise, resolve or retire affected requirements.
5. **Progress before repetition.** Work underway or waiting on an external party should not be repeatedly presented as forgotten internal work.
6. **Consequences before notifications.** Surface an issue when there is a meaningful reason, not simply because a field is empty.
7. **Evidence before assertion.** Important facts and suggested resolutions should link to their source.
8. **Lawyer control.** Lawyers can confirm, correct, dismiss, defer, assign or mark a requirement not applicable. AI does not silently decide legal strategy or create authoritative procedural requirements.

## 3. Scope of awareness

The engine should ultimately operate across:

- **Clients and contacts:** identity and contact details, onboarding, instructions, unanswered communication and confirmation.
- **Matters:** matter context, procedural stage, missing or unverified information, activity, dependencies and next actions.
- **Tasks:** assignment, due dates, blockers, waiting states, completion and duplicate work detection.
- **Documents:** expected, requested, received, linked, reviewed, signed, superseded and potentially incomplete material.
- **Court events:** appearance type, orders, deadlines, preparation and changes.
- **Communications:** requests, responses, commitments, instructions and source evidence.
- **Firm operations:** unassigned work, inactive matters, workload bottlenecks, follow-ups and financial administration.

The same underlying requirement must be represented once and reused across the matter workspace, Today and related records. Do not create separate copies of one issue for each screen.

## 4. Separate applicability, progress and time

These are separate dimensions. Do not collapse them into a single "complete / incomplete" checkbox.

### 4.1 Applicability

| State | Meaning |
|---|---|
| Unassessed | It is not yet known whether the requirement applies. |
| Applicable | The requirement has been established as relevant. |
| Not applicable | A lawyer or authorised rule has established that it does not apply. |

A requirement can remain unassessed for a period without generating an overdue warning. A newly opened matter must not be assumed to have completed every eventual intake or preparation step.

### 4.2 Activation

| State | Meaning |
|---|---|
| Not triggered | The event or matter stage that makes the requirement active has not occurred. |
| Active | The requirement is currently relevant and can progress. |

Examples of triggers include a court event being created, a court order being recorded, a brief being received, a client conference occurring or a lawyer confirming that a document is required.

### 4.3 Progress

| State | Meaning |
|---|---|
| Not started | Applicable work has not begun. |
| In progress | Someone is actively working on it. |
| Waiting | Progress depends on a client, court, prosecution, third party or another event. |
| Completed | The requirement has been resolved with appropriate confirmation or evidence. |
| Dismissed | An authorised user has deliberately dismissed the suggestion or requirement, with a reason where appropriate. |

"Missing" is not a universal progress state. It is a conclusion that can only be made when a specific information requirement is applicable and the available evidence establishes that the information is absent.

### 4.4 Evidence and verification

A requirement can have several distinct evidence milestones. For example:

Requested → awaiting receipt → received → linked to matter → reviewed → review outcome recorded → further action.

Receipt must not imply review, completeness or satisfactory content. An uploaded file should not automatically close a requirement unless the matching and resolution rules support that conclusion and any necessary lawyer confirmation has occurred.

## 5. Temporal awareness

The system must understand different kinds of dates and their meaning.

| Timing field | Meaning | Behaviour |
|---|---|---|
| Expected date | When a response or event is anticipated | Passing alone does not make an item overdue. |
| Due date | An actual recorded deadline or target | Can become overdue when passed. Its source and authority must be retained. |
| Follow-up date | When a waiting item should be checked | Creates a follow-up when reached. |
| Review date | When an unresolved item should be reassessed | Creates a review prompt when reached. |
| Activation date | When the requirement became relevant | Supports lifecycle history and elapsed-time context. |

### 5.1 Timing sources

Each date should retain its own source where appropriate:

- Court order or direction.
- Applicable procedural rule.
- Firm workflow.
- Lawyer-entered date.
- Expected external response.
- AI estimate.

An AI estimate or expected response must never be presented as a court-ordered or statutory deadline. A due date should be used only when the record supports treating it as an actual deadline or firm target.

### 5.2 Timing evaluation

The initial deterministic timing evaluator is implemented in `src/lib/legalos/temporal-awareness.ts`. It is a pure domain function and does not read or write the database.

It evaluates the following states:

- Unassessed.
- Not applicable.
- Not triggered.
- Completed.
- Dismissed.
- Timing needs review.
- Overdue.
- Follow-up.
- Review due.
- Upcoming.
- In progress.
- Waiting.
- Not due.

The evaluator deliberately applies these rules:

- Unassessed, not-applicable and not-triggered requirements do not create attention.
- Completed and dismissed requirements do not remain in the attention queue.
- A recorded due date can become overdue.
- A passed expected response date alone does not become overdue.
- A follow-up is suggested only when an explicit follow-up date is reached.
- A review prompt is raised when an explicit review date is reached.
- Future milestones can be shown as upcoming without being called overdue.
- Invalid timing data is surfaced for correction rather than silently ignored.
- No due date does not automatically mean that a requirement is missing.

The upcoming window is a presentation rule, not a legal deadline calculation. Jurisdiction-specific business days and holidays must be handled by an appropriately tested scheduling service before calculating procedural deadlines.

### 5.3 Example: a long-running matter

- **Matter opened:** requirements may be unassessed or not triggered. No blanket missing-information alert.
- **Initial conference:** instructions become in progress as they are gathered.
- **Disclosure requested:** the requirement becomes active and waiting on the prosecution.
- **Expected response date:** recorded as an expectation, not a legal deadline.
- **Follow-up date:** if no receipt is found by this explicit date, LegalOS suggests checking or following up.
- **Material received:** the receipt milestone is resolved, but review remains open.
- **Court date approaches:** appearance-specific preparation requirements become more prominent according to the actual matter context and authoritative directions.
- **Court date changes:** affected deadlines, priorities and dependencies are reassessed.
- **Requirement no longer applies:** it is marked not applicable or retired with history, not left as a permanent warning.

### 5.4 Matter age, activation windows and event-relative timing

Elapsed time must be interpreted in context. A matter being six months old does not, by itself, mean that its client information is missing, its preparation is overdue or that the lawyer has neglected it. Matters can remain open for months or years while information is progressively gathered, requested, confirmed or becomes relevant.

LegalOS must keep these clocks separate:

- **Matter age:** how long the matter has existed. Useful for reporting and configurable inactivity review, never a missing-information deadline by itself.
- **Time since request:** how long a client, court, prosecution or third party has had to respond. This is context, not automatically a deadline.
- **Expected response:** when a response is anticipated. Passing this date alone does not create an overdue status.
- **Follow-up window:** the date the lawyer or firm chooses to check or chase an outstanding response.
- **Procedural due date:** an actual deadline supported by an order, rule or lawyer-confirmed target.
- **Next event horizon:** time remaining until a court appearance or other milestone, which may change the relevance and priority of preparation items.
- **Last substantive activity:** a signal for a review suggestion, subject to matter type, stage and firm policy—not an automatic conclusion that a matter is neglected.

Templates should be able to express when an item becomes relevant, not merely list it. Examples include:
- Only after a court appearance is scheduled.
- When a court order or direction is recorded.
- When disclosure is requested or received.
- After a client conference or instruction request.
- A configurable number of days before a particular court event.
- At a lawyer-selected review or follow-up date.

Where timing is relative to an event, store the rule/anchor and source, not just a copied timestamp. If an appearance is adjourned or rescheduled, recalculate event-relative dates and show the lawyer what changed. Do not silently move an independent court-ordered deadline or lawyer-entered date. An item that is not yet triggered remains quiet; an item that is triggered but unassessed is still not a confirmed omission.

An inactivity prompt must be framed as a question ("This matter has had no recorded activity for the firm's review interval") with the last activity and relevant context shown. It must not be worded as "overdue" or "missing" unless an actual, applicable deadline or follow-up date supports that conclusion.

**Implementation status:** the current schema and evaluator already separate applicability, activation, expected/due/follow-up/review timing and keep new template items unassessed/not triggered. Configurable activation conditions, event-relative offsets, reliable rescheduling and inactivity review policies remain planned work; do not imply they are implemented yet.

## 6. Requirement, task and evidence are different records

The domain model must distinguish:

- **Requirement:** what needs to be obtained, done, reviewed or confirmed.
- **Task:** an assigned piece of work that may help satisfy a requirement.
- **Evidence:** the document, communication, note or confirmation that demonstrates progress or resolution.
- **Dependency:** another requirement, task or event that affects whether this work can proceed.

A requirement may have no task yet, may be satisfied by an existing task, or may have several tasks. A requirement must not create duplicate tasks merely because it appears on multiple screens.

Before creating persistent tables, inspect and reuse the existing `tasks`, `matter_events`, disclosure, evidence, document, communication and audit models. The requirement schema should be added only after its relationship to those existing records and their RLS/ethical-wall controls is designed.

Potential persistent requirement fields include:

- Firm, matter and optional court-event identifiers.
- Requirement type and description.
- Applicability and activation states.
- Progress state.
- Origin: court/procedural, firm workflow, lawyer-created or AI suggestion.
- Source references and source version/effective date.
- Expected, due, follow-up and review timestamps.
- Per-date timing source.
- Waiting party and responsible member.
- Linked task, document, communication and evidence identifiers.
- Resolution reason, actor and timestamp.
- Created/updated and last-reassessed timestamps.

Use explicit foreign keys and constraints, firm/matter scoping, RLS, matter ethical-wall enforcement, audit history and indexes that support the real query patterns. Never rely on client-side filtering for access control.

## 7. Court Preparation Intelligence

Court Preparation Intelligence is one application of the shared Awareness Engine, not a separate checklist engine.

### 7.1 Understand the appearance

Use:
- Court and jurisdiction.
- Appearance type.
- Matter type and procedural stage.
- Court date and current status.
- Recorded orders and directions.
- Applicable deadlines.
- Current matter information.
- Existing tasks, documents, communications and registers.
- Previous appearance outcomes.

Different appearances require different preparation. A mention, bail application, committal, defended hearing and sentencing must not inherit one universal checklist.

### 7.2 Classify the origin of preparation requirements

1. **Court/procedural requirement:** supported by an identifiable order, direction or applicable procedural source.
2. **Firm workflow:** configurable administrative or practice procedure.
3. **Lawyer-created:** manually added or confirmed by a practitioner.
4. **AI suggestion:** inferred from matter context and awaiting lawyer review.

Every requirement should retain its source and date/version where relevant. Public procedural guidance can inform templates but must not be treated as a complete or authoritative checklist for every matter.

### 7.3 Preparation workflow

Potential requirements include confirming appearance details, obtaining and reviewing disclosure, confirming client instructions, identifying witnesses and evidence, preparing documents and recording post-appearance outcomes. Each item is conditional and must be assessed for applicability.

The workspace should show:
- Applicable requirements.
- Completed items and their evidence.
- Work in progress.
- Items waiting on external parties.
- Upcoming deadlines.
- Follow-ups and review prompts.
- Dependencies and suggested actions.

Do not use a percentage as a legal-readiness score. If a count is shown, describe it as tracked workflow items, not readiness.

### 7.4 Automatic progress detection

When an email or document appears to satisfy an outstanding request, LegalOS can suggest the match, link the source and ask for confirmation where necessary. Receipt, filing/linking, review and review outcome remain separate milestones.

A court date change, new order or changed procedural stage should trigger reassessment of affected requirements. The system should preserve history and explain what changed.

### 7.5 Versioned preparation templates and reconciliation (planned)

Templates are firm-configured workflow starting points, not universal statements of legal necessity. The first implementation should not ship a generic criminal-law checklist that implies every item applies to every appearance.

A template should be scoped by:
- Firm and template owner.
- Jurisdiction and court/registry where relevant.
- Matter type, proceeding type, appearance type and procedural stage.
- Effective version, publication date and review status.
- Stable template-item key and explicit applicability/activation rules.

Each template item may define:
- The work or information to consider.
- A stable key, title, context and priority.
- Applicability conditions and the event/state that activates it.
- A dependency on another requirement or confirmed fact.
- Optional expected-response, due, follow-up or review timing rules.
- Whether it is a firm workflow suggestion or references a specific authoritative order/source.

**Application must be idempotent.** Applying the same template version to the same court appearance must not create duplicate requirements. The stable template key/version and appearance association provide that identity.

**Template updates must be non-destructive.** Applying a newer version must not silently delete, overwrite, dismiss or reset requirements already assessed by a lawyer. LegalOS should compare versions and present proposed additions/changes for review. A lawyer decides whether an existing requirement remains applicable, changes, or is retired; the history preserves that decision.

**Authority must remain explicit.** A firm template is a firm workflow, not a court order. A court/procedural requirement needs a specific source record and provenance. An AI-discovered item remains a suggestion until a lawyer confirms it. The trusted generator—not an ordinary browser write—assigns non-lawyer origins and template identity.

The first firm-template implementation is now present:
- Firm owners can create a template scoped by jurisdiction, court, matter type, appearance type and procedural stage.
- Each template has sequential draft/published versions. Published versions are immutable.
- Stable item keys are namespaced by the template key and retained across versions.
- Owners manage templates in Settings → Workflows & automation. Owners and solicitors can apply a published version to a specific matter court event.
- Applying the same version repeatedly is idempotent. New items are created in quiet unassessed/not-triggered states.
- When a newer version changes or removes an item, the application returns a reconciliation summary. Existing matter requirements are preserved and are never silently overwritten or deleted.

The lawyer-review workflow is now implemented. For a changed item, a lawyer can keep the current matter wording or update it to the published template wording. For an item removed from the template, a lawyer can retain it on the matter or mark it not applicable. The system records the reviewed version, decision, actor and time in the requirement row and append-only history. The queue is reconstructed from persisted application summaries and review markers, so it survives navigation and reload. It does not change progress, timing or assignment when wording is updated.

Applicability conditions, automatic matching to appearance metadata, event-driven template application and authoritative procedural sources remain future work. The migrations are repository-only until their hosted deployment is independently verified.

## 8. Intelligence architecture

The long-term Awareness Engine has five cooperating parts:

1. **Rules engine:** deterministic, versioned and explainable workflow requirements.
2. **AI interpretation:** extracts potential information, requests, dates and relationships from authorised sources; outputs suggestions with provenance and confidence.
3. **Event engine:** reacts to record changes and identifies which requirements need reassessment.
4. **Temporal layer:** evaluates activation, expectations, deadlines, follow-ups and review dates.
5. **Awareness/action layer:** prioritises issues, explains why they matter and presents appropriate resolution actions.

Conceptual flow:

Authorised records → event detection → rules and AI interpretation → temporal evaluation → prioritisation → lawyer review/action → record update and audit → reassessment.

The deterministic rules and temporal evaluator must be usable without AI. AI is an enhancement, not a prerequisite for basic requirement lifecycle correctness.

## 9. User experience

### Today

Today should become the firm's attention centre and answer: "What needs my attention right now?"

It should distinguish:
- Urgent action.
- Follow-ups due.
- Reviews due.
- Upcoming requirements and court events.
- Blocked work.
- Work waiting on others.
- Items being monitored.

Only attention-required items should interrupt the lawyer. Upcoming and monitoring items can remain visible without being treated as overdue.

Deduplicate the same underlying issue across sections and show the source, reason, responsible person and next action.

### Matter workspace

The matter workspace should show what is known, what is progressing, what is waiting, what is upcoming, what is unresolved and what may need action. The same requirement should link to the underlying task, document, communication or court event.

### Resolution actions

Where appropriate, let the lawyer:
- Open the source.
- Confirm or correct information.
- Record receipt.
- Mark a requirement reviewed.
- Assign or open a task.
- Set a follow-up or review date.
- Mark not applicable.
- Dismiss an AI suggestion with a reason.
- Record a resolution and supporting evidence.

Ask only short, contextual questions when the available evidence cannot establish the position.

## 10. Delivery sequence

1. **Foundations:** requirement taxonomy, applicability/progress/activation states, provenance, audit and timing semantics.
2. **Persistence:** reviewed schema and server-side requirement workflows with firm and matter access controls.
3. **Connections:** link requirements to existing tasks, documents, communications, events and evidence.
4. **Temporal operation:** follow-up scheduling, review scheduling, business-day handling and event-driven reassessment.
5. **Court preparation:** appearance-specific templates and source-grounded requirements.
6. **Today and matter surfaces:** prioritised, deduplicated, explainable attention.
7. **Document/email interpretation:** suggest links and possible progress changes, with lawyer confirmation.
8. **Advanced dependencies:** impact analysis and suggested next actions.
9. **Broader practice awareness:** clients, contacts, firm operations and cross-matter patterns within the user's permissions.

This work does not supersede the existing Document Centre, security, Australian data-residency and backup/recovery release gates. The initial deterministic foundations can progress without transmitting client information to an AI provider.

## 11. Acceptance criteria

The Awareness Engine is not ready for production use until tests demonstrate:

- A newly opened matter does not generate a wall of premature missing-information alerts.
- Unassessed and not-triggered requirements remain quiet.
- Not-applicable requirements are excluded from attention.
- Expected response dates are not confused with legal deadlines.
- A passed expected date does not become overdue without an explicit follow-up or actual due date.
- A genuine recorded deadline becomes overdue at the correct time and timezone.
- Waiting-on-client, waiting-on-court and waiting-on-third-party states are distinct.
- Completed and dismissed items leave the attention queue.
- New documents do not automatically count as reviewed.
- Court-date and order changes trigger affected reassessment.
- Requirements are not duplicated across Today and matter screens.
- Source provenance and resolution history remain available.
- Cross-firm and ethical-wall restrictions apply to every requirement, source, task and evidence lookup.
- Lawyers can correct, dismiss and mark requirements not applicable.
- Workflow progress is not presented as legal readiness.

## 12. Current implementation boundary

As of the first persistent requirement slice:

- The deterministic temporal evaluator exists in `src/lib/legalos/temporal-awareness.ts` with unit tests and is used for task timing in Matter Preparation.
- The Matter Preparation panel displays recorded matter context neutrally; unrecorded fields are not automatically failed readiness checks.
- Migrations `20261221133000_matter_requirement_lifecycle.sql`, `20261221140000_matter_requirement_provenance_and_source_detachment.sql`, `20261221150000_enforce_requirement_origin_provenance.sql`, `20261221160000_allow_lawyer_timing_provenance_updates.sql` and `20261221170000_audit_requirement_resolution_notes.sql` add matter-scoped requirement records, typed links to existing matter/client/event/task/document/communication/disclosure/evidence records, per-field timing provenance, optional IANA time-zone context, append-only lifecycle/source history and trusted-origin enforcement.
- Applicability, activation, progress and four independent timing fields are stored separately. Each timing field can carry its own provenance, and an optional validated IANA time zone preserves local wall-clock context. New requirements default to unassessed, not triggered and not started.
- Template keys are unique per matter or court appearance so repeated generation can be idempotent.
- Assignment validation, immutable creation identity, resolution timestamps, source-to-matter validation, firm membership, matter ethical walls and matter-write serialization are enforced in PostgreSQL.
- Requirement history is written by a restricted trigger and omits document/communication bodies and free-form descriptions.
- Source-link identity is immutable; authorised users can soft-detach an incorrect link, and the detach is recorded in history. A corrected link is a new row. Ordinary users cannot delete requirement records, edit source identity or write history directly.
- Authenticated server functions now support matter-scoped requirement reads, creation, updates, source linking and audited source detachment; strict input schemas reject invalid states and timezone-free instants.
- Authenticated users can create lawyer-origin requirements only. Timing-source labels such as court_order or procedural_rule are recorded as lawyer-supplied provenance, not independently verified by LegalOS; link the underlying source record. Non-lawyer origins and template identity are reserved for trusted generators.
- A first Matter Preparation panel now supports manual requirement creation, applicability/activation, waiting/follow-up, completion, reasoned dismissal/reopening, optional direct court-appearance association and per-appearance filtering, timing edits, source linking/detachment and a per-requirement history view. Dismissal reasons are captured in the append-only history.
- Firm-owned, versioned appearance-scoped workflow templates are implemented with owner-controlled draft/publish, additive application, persistent lawyer reconciliation and a database-enforced match to the selected court-event kind. Known legacy appearance labels are normalised consistently between the UI and database.
- The current template item model remains deliberately simple (stable key, title, description and optional category). Per-item applicability predicates, activation triggers, dependencies, event-relative timing offsets and safe rescheduling are **not yet implemented**.
- A first firm-wide Today queue exists for explicitly timed, applicable and active requirements. It is not yet the unified cross-domain queue that deduplicates requirements, tasks, court events and communications.
- Automatic document/email matching, AI interpretation and broader cross-practice awareness are **not yet implemented**.

This is a persistence and security foundation, not a completed Awareness Engine or a claim that the migration is deployed to a hosted project.
