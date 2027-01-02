# LegalOS CRM — workflow and pipeline design

Status: implemented CRM foundations now include structured intake and qualification; firm-configurable transactional pipelines with entry requirements, hold/closure reasons and stage targets; prospective stage history; opt-in internal follow-up task rules; private saved views; full-pipeline intake cohort/working-stage insights; client contacts, conflict-search coverage and non-destructive duplicate review. Existing board/list, client profile, conversion, secure linked documents, task follow-ups and audit workflows remain. No automatic outreach or verified legal deadline/acceptance is implied. Historical stage timing is unknown where not captured; existing stage snapshots preserve old names. Direct client follow-ups and full authorised client task counts are implemented. Hosted practitioner validation, reviewed transactional client merging, more comprehensive engagement/party/consent workflows and richer automation remain future work.

## Product objective

The CRM is the firm's relationship and intake workspace. It must manage the complete path from first contact through qualification, conflict review, engagement and client conversion, without losing the original enquiry or creating duplicate client records.

The CRM should open on Enquiries / Pipeline. The client register remains a separate destination and should not compete with the active intake workflow on first load.

## Core records and lifecycle

Keep these concepts distinct:

- **Enquiry:** a request for legal services or information. It may not yet be accepted by the firm and is not automatically a client.
- **Prospective client:** the person or organisation represented by an enquiry while the firm assesses suitability and completes its intake process. This is a relationship state, not a second duplicate contact record.
- **Client:** a person or organisation accepted by the firm or otherwise deliberately entered into its client register.
- **Matter:** a specific piece of legal work opened for a client. One client can have many matters.
- **Contact:** a person associated with a business client, opposing party, referrer or other relationship. Do not assume every enquiry contact is a client.

Conversion must preserve the enquiry, its source, notes, stage history and intake checks. It should either create one client or link to an existing client after duplicate review. Opening a matter is a separate deliberate decision.

## Enquiry intake record

### Implemented structured fields

The current enquiry record now captures:

| Field | Purpose |
|---|---|
| Name, email, phone | Contact identity and response details |
| Practice area | Broad legal service requested |
| Enquiry notes | Initial issue, context, dates and information supplied |
| Lead source | Website, phone, email, referral, repeat client, walk-in or other |
| Referral details | Person, organisation or firm that referred the enquiry |
| Urgency | Low, normal, high or urgent |
| Conflict check status | Not started, in progress, clear, potential conflict or conflict |
| Consultation date/time | Scheduled consultation time, if one exists |
| Pipeline status | Current fixed workflow status |

Conflict status is a manually recorded outcome only. It does not run a legal conflict search or replace a firm's conflict-check procedure.

### Recommended additional fields

Before building more automation, assess the need for:
- Contact availability (assigned intake owner and preferred contact method are implemented).
- Opposing parties and other relevant names for conflict review.
- More structured jurisdiction/location and verified limitation dates or court deadlines (reported key dates and free-text jurisdiction are implemented for triage).
- Estimated value / fee arrangement, only where appropriate.
- Engagement acceptance and closure date beyond current stage history (unsuccessful reason and hold review are implemented).
- Next follow-up date, follow-up owner and last successful contact.
- Consent and privacy notice acknowledgement where applicable.

Avoid placing confidential legal detail in a generic lead record before the firm has assessed conflicts and confidentiality obligations. Keep intake notes proportionate and permission-aware.

## Default pipeline (initial template)

A useful default pipeline should represent actual intake work rather than merely contact attempts:

1. **New enquiry** — received and awaiting triage.
2. **Initial review** — staff checks completeness, urgency and practice fit.
3. **Conflict check** — required parties identified and checked.
4. **Contact attempted** — first response or callback attempt made.
5. **Awaiting response** — firm has requested information or is waiting for the enquirer.
6. **Consultation booked** — consultation date/time agreed.
7. **Consultation completed** — meeting occurred; outcome must be recorded.
8. **Engagement offered** — scope, costs and engagement terms sent.
9. **Awaiting acceptance** — waiting for signed terms, instructions or payment where required.
10. **Accepted / converted** — client record created or linked after firm acceptance.
11. **Not proceeding** — closed with a reason.
12. **On hold** — temporarily paused with a next review date.

The default pipeline is seeded with New enquiry, Initial review, Contacted, Consultation booked, Accepted and Not proceeding. Firms can change this template. The legacy enquiry status remains as a coarse lifecycle field for existing quick views and compatibility; the configured pipeline stage is the board position.

## Stage movement rules

A stage transition should be an explicit, auditable action. Do not allow arbitrary status edits to bypass the engagement and conflict process.

Recommended transition requirements:
- New → Initial review: record the legal issue or practice area and at least one usable contact method.
- Initial review → Conflict check: identify the client and relevant parties.
- Conflict check → Contact attempted / Consultation booked: conflict status must be Clear, or a properly authorised reviewer must record the permitted exception. Potential conflict and Conflict must block progression.
- Consultation booked → Consultation completed: record the actual outcome; preserve booked time separately from completion time.
- Consultation completed → Engagement offered: record the firm's decision and proposed scope.
- Engagement offered → Awaiting acceptance: record when engagement terms were sent.
- Awaiting acceptance → Accepted / converted: record acceptance and create or link the client. Matter creation is optional and separate.
- Any active stage → Not proceeding: require a reason and preserve the close date.
- On hold: require a reason and a next review date.

A firm's own policy determines the precise checks and authorised exceptions. The software should not make legal acceptance decisions on the firm's behalf.

## Firm-configurable pipelines

Each firm should be able to configure its own pipelines. The configuration should be persisted server-side and shared by authorised staff in that firm, not stored only in browser local storage.

A future schema should separate:
- `crm_pipelines`: id, firm_id, name, description, applies_to (all enquiries or selected practice areas), is_default, active, created_by, timestamps.
- `crm_pipeline_stages`: id, firm_id, pipeline_id, name, stable_key, description, sort_order, colour, stage_type (active, won, lost, on_hold), is_entry_stage, is_terminal, required_fields, timestamps.
- `crm_enquiry_stage_events`: id, firm_id, enquiry_id, pipeline_id, from_stage_id, to_stage_id, actor_id, occurred_at, note, transition metadata.
- Enquiry record: pipeline_id, current_stage_id, assigned_to, next_follow_up_at, closed_reason, accepted_at and any additional structured dates.

The existing `enquiries.status` should not be overloaded to store arbitrary stage labels. A migration plan must preserve existing statuses and map them to the new default stages.

### Pipeline editor capabilities

Firm owners / authorised administrators should be able to:
- Create, rename, duplicate, archive and select a default pipeline.
- Add, edit, reorder and archive stages.
- Set stage descriptions, colours and active / successful / unsuccessful / paused type.
- Define required fields and transition restrictions.
- Choose which practice areas use a pipeline.
- Preview the board before activating changes.

Do not hard-delete stages that have enquiry history. Archiving a stage must require moving or mapping active enquiries first. Changing a pipeline must preserve the enquiry's audit trail.

## Board and list workspace

The board should show:
- Stage name, description and count.
- Enquiry name and a safe contact summary.
- Practice area, lead source, priority and conflict-check status.
- Assigned staff member and next follow-up date when those fields exist.
- Time in current stage, not just age since initial enquiry.
- Clear warnings for overdue follow-up, urgent matters and unresolved conflict checks.

Provide a list view for dense work and reporting. Filters should include pipeline, stage, assigned staff, practice area, lead source, priority, conflict status, age, consultation date and follow-up due date. Counts must state whether they cover loaded or all records. The register now displays exact matching totals and full-pipeline quick-view totals; stage counts intentionally represent loaded cards. Follow-ups due means an open task with a due timestamp at or before the current time, not an old enquiry. The separate received-2+-days view is receipt age, not time in the current stage.

## Follow-up and communication

A follow-up should be a task linked to the enquiry, with an owner, due date/time, completion state and outcome. Creating a task must not silently move the enquiry to another stage. Completing a follow-up should update the enquiry's last-contacted timestamp only when an actual contact outcome is recorded.

Email, phone and meeting activity should eventually appear in a chronological enquiry timeline. Do not imply that an email was sent or a call occurred unless an integration or user-recorded activity confirms it.

## Conversion and client handover

Before conversion:
- Check for likely duplicate clients by normalised email and phone.
- Show matching client records and require an explicit create-versus-link decision.
- Confirm conflict status and the firm's engagement decision.
- Preserve enquiry fields and audit history.
- Do not infer that a signed engagement or payment exists.

After conversion:
- Link the enquiry to the client record.
- Retain the enquiry as the source record.
- Offer optional matter creation with practice area and a meaningful matter title.
- Record who converted it and when.
- Avoid duplicate clients if the conversion action is retried.

## Permissions, privacy and audit

- Scope all records and queries to the active firm.
- Restrict pipeline configuration to owners / authorised administrators.
- Restrict sensitive intake notes and conflict information according to firm roles.
- Audit stage transitions, assignment changes, conflict-check changes, conversion and closure.
- Avoid putting unnecessary confidential detail into notification payloads or activity metadata.
- Do not treat the conflict status field as proof that a legally sufficient check was completed.

## Implementation sequence

1. Persist structured enquiry intake metadata and expose it in the form and board. **Implemented in the current intake metadata batch.**
2. Add clear filters for priority and conflict-check status. **Implemented in the current intake metadata batch.**
3. Design and migrate from fixed status values to firm-owned pipeline and stage records, including a safe mapping of existing enquiries.
4. Build the pipeline settings editor and role checks.
5. Add stage transition validation, event history and required-field rules. **Implemented foundations:** configurable required entry fields, owner-only transaction and version checks, hold/unsuccessful reason gates, prospective entry time and stage-history snapshots; conversion continues to require conflict clearance. Entry requirements are not retroactive.
6. Add assignment, next follow-up, and stage-age indicators. **Implemented:** assigned owners, linked tasks, due quick view, earliest incomplete tasks, stage target and prospective stage age, hold review filter and owner-configured internal follow-up rules.
7. Expand enquiry detail into a full timeline and conversion workspace. **Implemented foundations:** paginated manual activity with channel, direction, outcome and optional actual occurrence; prospective stage movement history; tasks, owner audit and atomic create-or-link conversion. A single merged timeline and external communication integrations remain future work.
8. Improve reporting and client relationship views. **Implemented foundations:** board/list, personal saved views, full-pipeline receipt-cohort source/outcome and workload metrics, client contacts with reversible archive and primary designation, exact-email/digits-only duplicate review (no merge), original enquiry links, client-document and activity registers. Next: reviewed migration-safe merge, verified engagement, and practitioner validation.

This document describes product requirements and implementation boundaries. Features marked as future work must not be represented in the UI as already operational.
