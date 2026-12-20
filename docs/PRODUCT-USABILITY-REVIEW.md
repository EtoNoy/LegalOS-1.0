# LegalOS product usability review

**Review date:** 20 December 2026  
**Scope:** Source-level first pass of the authenticated application and primary navigation. This is not a visual or user-observation audit; a browser walkthrough with a representative lawyer is still required.

## Product standard

LegalOS is being built for Australian law firms with 1–3 practising lawyers. It must cover the essential work of the practice while remaining clear, organised and easy to use. The product should carry the complexity; the lawyer should not have to.

## What is already present

The current authenticated application has a shared workspace shell with:
- Firm selection and account controls.
- Primary navigation for Today, Clients & CRM, Matters, Tasks & Follow-ups, Calendar, Communications, Documents and Payments.
- Management destinations for Settings and Integrations.
- Firm-wide search and Quick Add in the utility header.
- A live Today dashboard with urgent enquiries, upcoming court dates/deadlines, open tasks, matters without a next action, scheduling gaps and a firm snapshot.
- Dedicated workspaces for CRM, matters, calendar, documents, communications and billing.

These capabilities should be improved and connected, not rebuilt as parallel modules.

## Source-level findings and decisions

### 1. Navigation language should describe the lawyer's task

- **Payments** links to the full BillingWorkspace, whose page title is already “Billing” and which includes invoices, payments, time billing, receivables and reconciliation. “Payments” materially understates the workspace. Rename the navigation label to **Billing**.
- **Clients & CRM** is technically familiar but the acronym may be less clear than the task. Rename it to **Clients & enquiries**, which describes the two main records in the workspace without requiring the user to know the term CRM.
- **Tasks & Follow-ups** is longer than necessary. Rename it to **Tasks**; follow-up work remains available inside the relevant client/enquiry and task workflows.
- Align the CRM and task page headings with the shorter sidebar labels: **Clients & enquiries** and **Tasks**. Keep Communications separate for now. Its exact scope and relationship to matter activity should be validated with lawyers before moving or renaming it.
- Keep sample/preview destinations clearly separated from operational firm navigation.

### 2. Today is a strong operational starting point, but density needs validation

The live dashboard already surfaces urgent enquiries, past scheduled dates without outcomes, upcoming dates, tasks, enquiries to follow up, matters needing a next step, matters without a future date and a firm snapshot.

This is valuable coverage for a small practice. However, the screen contains several priority cards, five metric cards, multiple work queues and a side column. Some information may compete for attention or repeat the same underlying issue. Do not remove useful controls based on source inspection alone. Review the rendered page with a lawyer and determine:
- What must be visible immediately?
- Which alerts represent the same underlying action?
- Which sections are used daily, occasionally or rarely?
- Whether the lawyer can identify the next action without reading every panel.

### 3. Shared workspace shell is a leverage point

The authenticated shell provides the sidebar, current-page breadcrumb, global search, Quick Add, notifications and theme controls. Improve these shared patterns once and reuse them. Avoid local one-off page headers, action placements or filter behaviours where a shared pattern is appropriate.

### 4. Connected workflows matter more than module count

The existing product contains foundations for enquiry conversion, matter workspaces, document filing, tasks/events, time capture and billing. The next review should trace these as complete user journeys and look for repeated data entry, unclear transitions, missing context and inconsistent success/error feedback.

## Next validation tasks

1. Walk the application in an authenticated browser at desktop and mobile widths.
2. Observe a lawyer completing: new enquiry, conflict check, client creation, matter creation, task/date creation, document filing, time entry and invoice preparation.
3. Record confusion, dead ends, duplicate entry, unnecessary clicks and information that is hard to find.
4. Fix the three highest-impact usability problems before starting another major feature.
5. Re-test the same tasks and compare the experience.

## Guardrails

- Do not weaken firm isolation, matter ethical walls, audit history or financial controls to reduce clicks.
- Do not collapse trust accounting into ordinary invoicing.
- Do not present planned integrations or sample records as live functionality.
- Do not claim usability validation from source review or automated tests alone.
- Preserve the master vision; use the blueprint and roadmap to guide implementation.


## Dashboard data accuracy fixes

The source review identified two preview-versus-total count problems in the Today dashboard. The urgent-enquiry query displayed only five rows and the UI treated that preview length as the total. The upcoming-dates metric used the eight displayed agenda rows as its count. Both now use exact server-side counts while keeping the visible previews deliberately short. The upcoming-dates query explicitly counts scheduled dates only. The greeting now follows the selected workspace timezone, with a safe fallback if a saved timezone is invalid.

The dashboard now also has consolidated tablet and mobile breakpoints: the welcome panel stacks, metric cards reduce columns, the main and side columns reflow, and small-screen supporting text becomes more readable. The firm snapshot exposes overdue invoice counts and separate outstanding/overdue fee balances by currency to users with billing access. The dashboard now uses the ethical-wall-aware currency summary and hides legacy combined amounts if that RPC is unavailable, rather than adding unlike currencies together. Dashboard labels were tightened to avoid unexplained or awkward wording. These are source-level correctness and responsive-layout fixes covered by regression tests; actual rendered visual hierarchy and real-lawyer usability still require browser and user validation.


The next validation step is the [Small-firm usability test](SMALL-FIRM-USABILITY-TEST.md), which provides a synthetic-data task script for observing the real workflows described above. It has not yet been run with lawyers.

## Quick Add workflow review

Quick Add previously covered clients, matters, tasks, dates, time, notes, communications, invoice drafts and document scans, but it did not provide a direct way to record a new enquiry. A small practice often needs to capture a phone or email enquiry while working elsewhere in the system.

A new **Enquiry** action has been added. It:
- Captures the enquirer's name and optional contact details, practice area, brief notes, lead source, referral details and priority.
- Creates an enquiry only; it does not create a client or matter.
- Uses the firm's configured practice-area pipeline or default pipeline and assigns the enquiry to the current user.
- Leaves conflict status at **Not started**. It does not perform an automated conflict search; the user must complete the firm's conflict-check workflow before proceeding.
- Checks email and phone against existing client/enquiry records and shows possible-match warnings. If the match check fails, the user is explicitly told to search the CRM before recording the enquiry.

**Known limitation:** the duplicate hint checks email/phone matches, not name-only matches. It is advisory, like the existing CRM form; it is not a substitute for a deliberate conflict check.

The Quick Add mode selector now uses a labelled group of pressed buttons rather than a tablist without associated tab panels, and its choices wrap at narrow widths rather than requiring horizontal scrolling.
