# LegalOS foundation
- [x] Replace the raw communications record table with a searchable firm-wide activity register, client/matter context, CSV export and a role-scoped activity logging form using existing firm records.
- [ ] Add real email inbox/sending integration, threaded correspondence and calendar-linked communication workflows after provider and permissions design.
- [x] Extend the live firm overview with overdue-task metrics and role-gated partially-paid-invoice counts.
- [ ] Add matter health, recent correspondence and a richer next-actions view to the firm dashboard.
- [x] Establish editorial design system and shared, collapsible workspace.
- [x] Build Overview and initial structures for all eleven other departments.
- [x] Verify navigation, searching, filters, themes and mobile layout.
- [x] Explain sample-data boundaries and external connection steps.
- [x] Apply Frontline Lawyers as the firm name throughout the interface.
- [x] Organise client profiles into Overview, Matters & work, Documents, Activity and Follow-ups sections while preserving existing live records and actions.
- [ ] Verify the client profile sections, tab switching, modal behaviour and responsive layout in a connected runtime.
- [x] Expand the firm matters page into a live, paginated matter directory with client and responsible-member context, status filters, CSV export and links into the client's operational workspace.
- [x] Add a focused matter workspace entry from the firm matter directory, scoped to one matter with its client, status, responsibility, tasks, documents, activity and billing.
- [x] Add dedicated Overview, Tasks, Documents, Activity and Billing sections to the focused matter workspace, with role-aware billing visibility.
- [x] Add matter-specific court-date management, defence details, outcome capture and paginated date history.
- [ ] Add richer matter correspondence details and document preview/version history improvements.
- [ ] Verify the focused matter workspace, preview-only boundaries and mobile layout in a connected runtime.

# Priority 1 — Secure firm foundation
- [ ] Database: firms, profiles, memberships, roles, core legal tables, audit events, with firm-level RLS.
- [ ] Sign in, registration, password reset, sign out and protected pages.
- [x] Expand personal settings with system/light/dark themes, four accent palettes, comfortable/compact density, timezone, date format, week start, default calendar view, reduced motion, higher contrast and locally saved notification categories.
- [x] Apply personal week-start, default calendar-view and date-format preferences to the firm calendar; reset defaults safely when the active account changes.
- [ ] Apply personal timezone preferences consistently to calendar date grouping, task deadlines and all date/time displays.
- [x] Add authenticated personal display-name editing; account email remains managed by the authentication provider.
- [x] Improve team settings with role guidance, membership counts, role/status filters, explicit owner-promotion confirmation and last-active-owner safeguards.
- [x] Add an owner-only recent membership audit trail using existing firm audit events.
- [ ] Complete professional profile/signature details, cross-device preference sync, email invitations and invitation lifecycle, granular permission presets, firm branding assets and full auditable configuration history. See `SETTINGS-DESIGN.md`.
- [ ] Firm onboarding, current-firm switcher, firm settings and member management for owners.
- [ ] Automated security tests (cross-firm isolation, roles, suspension, self-elevation).


## Immediate-use workflows — development branch
- [x] Add a live firm-wide task and follow-up queue with open, overdue and completed views.
- [x] Replace the authenticated firm overview's sample figures and preview-only tasks with tenant-scoped live counts, open tasks, enquiry follow-ups and lawyer-only invoice balances.
- [x] Allow authorised active firm members to complete and reopen tasks from the queue.
- [x] Keep task creation in the existing matter workflow so tasks remain associated with legal work.
- [ ] Verify task queue against a test firm with multiple matters and members.
- [x] Keep unresolved past court dates on Today independent of the normal 14-day calendar lookback, with exact counts, paginated history and one-click navigation into the matter Dates tab.
- [ ] Add task assignment display using an approved firm-member directory.
- [x] Support standalone/general tasks with an optional matter association; assign new tasks to the creating member.
- [x] Add a one-click enquiry follow-up task action with an optional due date; assign it to the current member.
- [x] Add one-click status progression from New to Contacted, with dashboard refresh.
- [x] Filter the task queue by everyone, tasks assigned to the current member, or unassigned tasks.
- [x] Refresh the live dashboard whenever tasks are created, completed or reopened.
- [x] Show matter context and assignee names beside upcoming dashboard task deadlines.
- [x] Show firm-member names and email fallbacks in client matter responsibility labels instead of truncated account IDs.
- [x] Add stable, server-side pagination and exact total counts to the firm task queue; show loaded-versus-total context while filters operate on loaded tasks.
- [x] Add direct email and click-to-call links to dashboard enquiry follow-up entries.
- [x] Refresh client-profile CRM queries when tasks are completed from the firm-wide queue.
- [x] Assign new general tasks to any active firm member and display the assignee’s name.
- [x] Edit existing task descriptions, matter links, assignees and due dates with firm-scoped validation.
- [x] Add direct email and click-to-call links to client and enquiry contact details.
- [x] Create initial document filing records and first immutable versions atomically; failed version creation no longer leaves orphaned metadata-only document rows.
- [x] Align private storage policies with immutable version paths so initial uploads, resumable revisions, historical downloads and failed-upload cleanup use the version record as the authority, while preserving uploader ownership and matter ethical walls.
- [x] Remove legacy permissive Storage policy names left by the immutable-version migration; PostgreSQL combines permissive policies with OR, so replacement policies alone were insufficient to tighten the effective policy set.
- [x] Make failed-upload cleanup state and its audit event atomic, with an idempotent retry path; ensure the cleanup timestamp column exists in the forward migration.
- [x] Expose a recovery action for failed uploads whose storage-cleanup timestamp exists but whose audit event may be missing.
- [x] Enforce matter ethical-wall access inside the SECURITY DEFINER document-download audit RPC, rather than relying only on caller-side version reads.
- [x] Prevent a slower, earlier document upload from overwriting a newer version that finalised first.
- [x] Extend Document Centre server-side search to find records through their filing-folder names.


# Priority 2 — Daily operations and visibility
- [x] Export filtered client and enquiry lists to CSV.
- [x] Centralize CRM CSV serialization and harden formula-injection protection for values prefixed with whitespace or control characters.
- [x] Highlight open enquiries that have been sitting for 48 hours or longer.
- [x] Add enquiry quick views for all records, open enquiries needing follow-up after 48 hours, consultations booked and closed enquiries.
- [x] Sort active enquiries by oldest received first and keep closed enquiries after active work.
- [x] Flag likely existing client matches from enquiry email or phone before creating a separate client record.
- [x] Warn when a new or edited enquiry matches another open enquiry by email or phone, without blocking legitimate repeat enquiries.
- [x] Handle malformed enquiry timestamps without displaying invalid age values.
- [x] Change enquiry pipeline status directly from the enquiry list.
- [x] Filter the firm task queue by overdue, due today, due within seven days, or no due date.
- [x] Prioritise open tasks by nearest deadline and keep completed work below active work.
- [x] Show overdue task labels and deadline priority within each client matter.
- [x] Export the currently filtered task list to CSV.
- [x] Show due-within-seven-days task count in the task workspace.
- [x] Add click-to-email and click-to-call links to client profile contact details.
- [x] Search and filter client activity history by type and text, with a spreadsheet-safe CSV export of the visible records.
- [x] Search and filter client matters by title, reference, practice area and matter status, including a dedicated open-matters view.
- [x] Enquiry-to-client conversion (create or link, optional matter) with server-side duplicate matches and an idempotent client-note link; an atomic RPC and `enquiries.client_id` are specified in `BACKEND-REQUESTS.md`.
- [x] Prevent manual enquiry status changes from claiming conversion until a durable client relationship and atomic conversion workflow exist; preserve already-converted records.
- [x] Add an owner-only enquiry audit-history viewer using existing database audit events (record changes, not calls or correspondence).
- [ ] Add a durable enquiry owner field and full enquiry activity timeline after the database schema change is approved.
- [x] Add automated tests for CSV escaping, task due-date filters and enquiry status transitions.
- [ ] Run full typecheck, lint, build and runtime verification in a connected environment.
- [x] Add progressive server-side pagination to secondary firm record directories (including matters), with stable ordering and explicit loaded-record counts.


# Priority 3 — Client integrity and interaction quality
- [x] Keep modal focus management stable while forms rerender, so typing remains in the selected input instead of focus jumping back to the opener.
- [x] Validate client activity records against the selected client and, when supplied, ensure the linked matter belongs to that same client and firm.
- [ ] Add atomic enquiry-to-client conversion after the database relationship and transaction path are approved.
- [x] Add duplicate-client review warnings for matching email/phone without silently merging records.
- [x] Normalize Australian national and international phone formats before comparing possible client duplicates.


# Priority 4 — Matter visibility and billing workflow
- [x] Add a unified recent matter activity feed combining recorded communications, tasks, document-register entries, invoices and payments.
- [x] Sort matter events newest-first and limit the feed to the latest 15 events for a readable client workspace.
- [x] Add invoice-payment recording through one atomic database RPC that locks the invoice, validates the remaining balance and records the payment plus invoice status together. Apply `20261216130000_atomic_invoice_payment_recording.sql` and `20261216140000_invoice_payment_totals.sql` before using this workflow in the live database.
- [ ] Add a durable enquiry-to-client relationship and atomic conversion only after the database schema change is approved.


# Priority 5 — Document centre experience (frontend first)
- [x] Replace the generic document records table with a dedicated firm document-centre layout.
- [x] Document the frontend-first document-centre information architecture, separating filing scope, folder location, category, status and immutable version history in `DOCUMENT-CENTRE-DESIGN.md`.
- [x] Provide a central library view, suggested folder taxonomy, folder navigation and client-file navigation.
- [x] Show existing document records with client and matter context when that relationship is available.
- [x] Include active and inactive clients in the filing association selector.
- [x] Design the filing flow with explicit General / Client / Matter destinations, client-scoped matter selection and folder choice.
- [x] Add a multi-file local filing queue with per-file category and status review, duplicate warnings where supported, drag-and-drop, total-size summary and clear/remove controls; metadata remains preview-only.
- [x] Add bulk document selection and metadata filing updates for category, status and matter association using existing server actions.
- [x] Add switchable dense list and visual card layouts to the document register, preserving selection and page actions in both views.
- [x] Make the current backend boundary explicit: the filing panel is a frontend preview and does not upload or persist files/folders.
- [x] Add document status/category filters, sorting, and expanded search across document, client and matter details (frontend only).
- [x] Add a document detail view with filing metadata, accurate stored-file/failed-upload states, MIME-aware preview guidance and version-history continuity; cover the messaging with focused tests.
- [x] Clear stale signed preview state whenever the user switches or closes document records, and make version-history actions responsive on narrow screens with focused regression tests.
- [x] Identify the exact version number, current/historical state and upload date in the preview header.
- [x] Expand the filing preview with description, tags, file metadata and a live filing summary without persisting anything.
- [x] Improve local file-selection review with readable file sizes, extension identification, last-modified date and a clear-file action; metadata remains browser-only.
- [x] Add a dedicated client-profile document list, sorted newest first and showing each record's matter, category and status.
- [x] Add searchable active/inactive client navigation and client search in the filing preview.
- [x] Group the folder navigation into collapsible Client work, Legal work and Administration sections.
- [x] Add a matter-level document filter alongside client, status and category filters.
- [x] Surface existing document categories as navigable folders so custom legal categories are not hidden outside the main library.
- [x] Add collapsible persistent folder-tree navigation with nested visibility and cycle-safe rendering.
- [x] Add expand-all and collapse-all controls, with memoized folder-path indexing and destination-aware folder filters.
- [x] Limit the no-stored-file integrity review to document records; load the full matter directory only for missing-client and orphaned-matter checks, with separate completion states and retry paths.
- [x] Memoize folder breadcrumb paths and index descendants once so sorting and move-target discovery avoid repeated full-tree scans.
- [x] Precompute folder descendant membership and aggregate document counts across nested folders, avoiding repeated document-by-folder scans during navigation and empty-folder checks.
- [x] Persist each firm's expanded/collapsed folder navigation state locally, isolated by firm.
- [x] Make document-detail folder locations clickable
- [x] Add clickable root-to-current folder breadcrumbs in the library toolbar and synchronise client/matter filters to the selected folder's filing destination.
- [x] Expand ancestor folders automatically when opening a filing location from document details or breadcrumbs; preserve selection and reveal the destination after moving a folder.
- [x] Preserve the active folder, client or matter as the default upload destination when opening Prepare filing.
- [x] Reject folder moves and nested-folder creation that would enter a circular ancestry chain, with database trigger enforcement retained as the final authority.
- [x] Translate duplicate sibling-folder name conflicts into a clear, actionable message for create, rename and move operations.
- [x] Restrict folder move targets to the exact same filing destination, exclude descendants, and validate the destination again on the server before moving.
- [x] Create nested folders using the selected parent folder's destination rather than unrelated page filters; validate parent scope and client/matter relationship server-side.
- [x] Add progress, explicit failure feedback and retry to full document relationship-integrity reviews.
- [ ] Replace full-browser relationship-integrity scans with database-side counts and keyset-paginated issue results for very large document libraries.
- [x] Add at-a-glance document status views for all records, items needing review (draft/received), final records and archived records.
- [x] Add an uncategorised-document quick view so records without a filing category can be reviewed separately.
- [x] Add a no-matter-linked quick view and distinguish general filings from records whose matter/client relationship cannot be resolved.
- [x] Add a combined needs-filing quick view for records missing either a matter link or a filing category, with a live count.
- [x] Add client-side pagination and page-size controls for the currently loaded document results, with explicit matching-record ranges.
- [x] Add rolling 7-, 30- and 90-day document date filters, with invalid/future timestamps excluded from bounded windows.
- [x] Keep matter choices scoped to the selected client in the library filter and reset stale matter selections when switching client context.
- [x] Warn about likely duplicate document metadata within the same matter and category in the local filing preview; file contents are not compared.
- [x] Add Escape-key dismissal for document filing and detail dialogs.
- [x] Normalize duplicate display folder names when existing free-text categories differ only by case or formatting.
- [x] Export the currently filtered, loaded document records to CSV with spreadsheet-formula injection protection.
- [x] Allow authorised active firm members to update document names, filing categories, statuses and matter associations through a server-validated, firm-scoped operation.
- [x] Add server-side, firm-scoped document pagination with exact total counts and progressive loading beyond the first 100 records.
- [x] Add progressive firm-scoped pagination for client and matter directories in the document centre, keeping filing and relationship filters usable beyond the first 100 records.
- [x] Extend progressive pagination to the main CRM client/enquiry lists and secondary firm record directories, including the standalone matters page.
- [x] Add a matter-client relationship quick view that loads the full matter directory before reporting documents linked to matters without client associations.
- [x] Separate documents with orphaned matter references from valid matters that are missing a client, and keep both integrity views hidden behind a complete relationship review.
- [x] Keep the General / unassigned client-file view limited to documents with no matter association, rather than including broken matter links.
- [ ] Complete the broader document integrity review for orphaned matter references and all incomplete filing metadata.
- [x] Implement persistent folders, private file uploads, immutable version history, secure previews/downloads and document activity. See `DOCUMENT-STORAGE-IMPLEMENTATION.md`.
- [ ] Add atomic initial document/version creation, malware scanning, OCR, retention and legal-hold workflows.
- [ ] Verify Australian data-residency requirements, private storage policies, firm membership checks and cross-firm isolation before real client documents are uploaded.


- [x] Show recorded file size in the document register and cards, allow file-size sorting, and distinguish unknown size from zero bytes.

## Calendar and scheduling
- [x] Replace the authenticated sample calendar with live firm task deadlines in Week, Month, Day and Agenda views.
- [x] Add staff filtering, completed-task visibility, overdue indicators and progressive loading.
- [x] Create task deadlines directly from the selected calendar date.
- [x] Add tested date-range and safe month-navigation helpers.
- [x] Require a non-empty court outcome before a scheduled event can be marked completed, enforced in both the UI/server function and a database trigger.
- [x] Replace the capped client-side comparison for matters without future dates with one RLS-aware database anti-join, avoiding false warnings or omissions caused by the old 500-matter / 2,000-event limits.
- [x] Add first-class court events (mentions, hearings, sentence, bail, trial, disclosure and filing deadlines) with a Dates tab on each matter, defence fields (court, charges, bail, Legal Aid, disclosure), calendar display, Today screen section and a "no upcoming date" warning. Migration: `20261215200000_matter_events_and_defence_fields.sql` (must be applied to Supabase).
- [x] Add exact-count, stable pagination to firm court-date queries so the calendar can load beyond the previous 500-event cap; Today fetches the nearest future dates separately from the unresolved-past queue.
- [x] Flag possible overlapping scheduled court dates assigned to the same responsible solicitor in the firm calendar; only compare recorded intervals or exact start-time collisions and label them as possible conflicts.
- [x] Phone reminders: private per-user calendar link (`/api/calendar/<secret>.ics`, migration `20261215210000_calendar_feed.sql`) with alerts 1 week, 1 day and 2 hours before each court date. Only a hash of the secret is stored; suspended members and ethical walls are respected; notes, charges and outcomes are never included.
- [x] Quick add button in the top bar: court date, task or phone scan (photos combined into one PDF on the device and filed to the matter in private storage).
- [ ] Email/SMS/push reminders sent by LegalOS itself and client appearance reminders, after a provider is chosen. Google Calendar ignores alerts in subscribed feeds, so Android users rely on Google's own notification settings.


## Notifications and attention
- [x] Replace sample notification content with live overdue-task, overdue partially-paid-invoice and recent new-enquiry attention items.
- [x] Add a notification count badge based on live firm records and refresh the attention summary periodically.
- [x] Include scheduled court dates in the past that still need an outcome, with exact counts and matter context; preserve ethical-wall filtering and tolerate an uninstalled matter-events migration.
- [x] Surface enquiries left in new/contacted status for more than 48 hours in the attention centre, and use exact new-enquiry counts instead of the five-item preview count.
- [ ] Add persistent notification read/unread state, assignment notifications, email/push delivery and reminder scheduling after notification event design.


## Global search and navigation
- [x] Make global search open the exact matching client, matter, document, task or communication record rather than only navigating to a generic directory.
- [x] Automatically load additional record pages until the selected search result is found, then open the relevant profile, workspace or detail editor.
- [ ] Add cross-record search by document content, correspondence body and advanced filters after indexing and privacy requirements are designed.


## Search coverage
- [x] Include logged communication body text in firm-wide search results, in addition to subject lines.
- [ ] Add indexed document-content search and broader correspondence indexing with retention, privacy and performance controls.


## Staff and permissions
- [x] Replace exposed account IDs in the firm membership list with member names and email addresses from firm profiles.
- [x] Add staff search, membership status filtering, and team/active/suspended counts.
- [ ] Design a detailed permission matrix for client, matter, document, billing and administrative access before adding per-feature controls.


## Defence workflow additions
- [x] Criminal defence checklists (new matter first week, court appearance preparation, finalising a matter) in the task checklist picker.
- [x] People on a matter (co-accused, witnesses, complainant, prosecutor, police, experts), searched by the conflict check. Migration: `20261215220000_matter_parties_and_public_enquiries.sql`.
- [x] Printable court list (`/court-list`): this week or the next 7, 14 or 30 days, grouped by day, with print styles.
- [x] Opt-in public enquiry form (`/enquire/<firm id>` and `POST /api/enquiry`): owner switches it on in Settings; enquiries land in the default pipeline as website leads, urgent ones are pinned on Today. Honeypot, 20 per hour limit and 10 minute duplicate check in the database.
- [ ] Review requests: deliberately not built yet. Check NSW legal advertising and testimonial rules with the Law Society before asking clients for public reviews; a private feedback request is the safer first step.
- [ ] Time recording and invoices from time entries (see BACKEND-REQUESTS.md item 3).
- [ ] Verify mobile layouts and the Quick add scan flow on a real phone.


## Atomic enquiry conversion — 16 December 2026

Enquiries now have a durable, firm-scoped `client_id` relationship. Conversion runs through one database transaction: it locks the enquiry, verifies the active firm and any selected client, creates or links the client, records the source enquiry as an internal client note, optionally opens a matter for an owner/solicitor, and marks the enquiry converted with its won pipeline stage. A retry returns the existing relationship rather than creating a second client or matter. Existing legacy conversion notes are backfilled only when they identify exactly one client, avoiding ambiguous links.

Migration: `20261217190000_atomic_enquiry_conversion.sql`. It is committed to the repository and must be applied and verified in the connected Supabase project before using the new conversion path. This does not itself verify the live database.


## Matter time recording — 16 December 2026

Matter workspaces now include a dedicated time tab. Firm members can record a work description, duration, work date and billable/non-billable flag. Entries are scoped to the matter and firm, visible only to members who can access the matter, and the database prevents future-dated entries using the Australia/Sydney business date. Users can update or delete their own entries; owners and solicitors can manage entries for the firm. This is time capture only: it does not set hourly rates, calculate fees, generate invoice lines or perform trust accounting.

Migration: `20261217200000_matter_time_entries.sql`. It is committed but not verified as applied to the connected Supabase project.


## Conflict search completeness — 16 December 2026

Conflict search now counts all matches across clients, enquiries, matters, communications and matter parties. It refuses to present results as complete if any category exceeds the 100-record retrieval boundary, instructing the user to refine the search instead of silently hiding matches. Regression coverage: `conflict-search-completeness.test.ts`.


## Related people and conflict checking
- [x] Add family, friend, support-person, employer and other-contact roles to the matter people register.
- [x] Capture optional email and phone details for matter-related people, with server-side validation and database length constraints.
- [x] Display related contacts on the client profile while retaining the matter association and ethical-wall filtering.
- [x] Allow owners and solicitors to edit related-person details.
- [x] Include related-person names, notes, email addresses and phone numbers in conflict search and CSV output.
- [ ] Apply and verify the role/contact migrations against a non-production Supabase project and test ethical-wall behaviour with multiple users.
- [ ] Design a separately permissioned client-level contact register only if a safe access model can be established without bypassing matter ethical walls.
