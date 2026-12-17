# LegalOS document centre — product and information architecture

Status: product design specification and implementation tracker. Direct client filing, persistent folders, private storage, signed downloads and an initial immutable-version workflow are implemented in code; all pending migrations must be applied and non-production security tests completed before real client files are used.

## Product objective

The document centre should become the firm's dependable source of truth for legal files. A lawyer should be able to locate the right file quickly, understand exactly which client and matter it belongs to, see whether it is current, and know who changed or accessed it.

The experience must never imply that a file is safely stored when LegalOS only has a metadata record.

## Core design decisions

### 1. Separate filing location from document classification

These are different concepts and must not share one field:

- **Filing location** answers where the document lives: firm library, general firm filing, a client file, or a matter file, optionally inside a nested folder.
- **Category / document type** answers what the document is: correspondence, court document, evidence, contract, costs disclosure, invoice, identity document, and so on.
- **Status** answers where it is in its lifecycle: draft, received, under review, approved/final, archived.

Persistent folders are implemented as a separate model. Categories remain independent document metadata.

### 2. Support three explicit filing scopes

| Scope | Required relationship | Intended use |
|---|---|---|
| General firm filing | firm only | Firm policies, precedents, templates and administration |
| Client file | client | Identity, engagement documents and client-wide correspondence not tied to one matter |
| Matter file | client and matter | Pleadings, evidence, advice, correspondence and other matter-specific records |

A matter must belong to the selected client. A client-level document must not be silently treated as general merely because it has no matter. This requires a durable client relationship on the document record, not only an inferred relationship through matter_id.

### 3. Keep folders and categories independent

Folders should be a navigational hierarchy with explicit scope. Categories should be metadata used for filtering, reporting, retention and future automation.

A folder can contain documents of different categories. A category can appear in multiple folders. Renaming a category must not move documents; moving a folder must not silently rewrite document classifications.

### 4. Preserve document identity and history

A document is the logical record. Each uploaded revision is an immutable version belonging to that record. Replacing a file must create a new version rather than overwrite the previous object.

The document detail view identifies the current version and lists chronological revisions, including uploader, timestamp, filename, size and upload state. New uploads receive unique storage keys; the current pointer changes only after the new object has uploaded successfully.

## Proposed information architecture

### Document centre

**Left navigation**
- Firm library
  - General
  - Precedents and templates
  - Policies and administration
- Client files
  - Searchable client list
  - Each client expands to its folders and matters
- Matter files
  - Searchable matter list
  - Each matter opens its dedicated filing tree
- Saved views
  - Recently added
  - Needs review
  - Drafts
  - Final
  - Archived
  - Uncategorised
  - Missing client or matter relationship
  - Duplicate candidates

**Main workspace**
- Search and filter controls
- Current filing location and breadcrumb
- List / card presentation
- Columns: document name, client, matter, category, status, version, modified date, modified by
- Multi-select and bulk actions
- Pagination / progressive loading with clear loaded-versus-total context

**Document details**
- Identity: name, reference, file type, size, checksum
- Filing location: firm / client / matter / folder breadcrumb
- Classification: category, tags, status
- Ownership: uploaded by, created date, last modified by, last modified date
- Current version and version history
- Activity: upload, version, move, rename, archive, download and access events
- Related client and matter links

### Filing workflow

1. Choose General, Client or Matter.
2. Select the client when required.
3. Select a matter only for Matter filing; the matter list must be scoped to the selected client.
4. Choose a destination folder within that scope.
5. Add or confirm document name, category, status and optional tags.
6. Review every file in a multi-file queue, including its own destination, category and status.
7. Show possible duplicates as warnings, never as automatic destructive merges.
8. Confirm the filing summary before upload.
9. After storage is implemented, show upload progress and a clear success or failure state for each file.

The filing queue now creates firm-scoped document records and uploads file bytes to a private storage bucket. The bucket and RLS policies are provisioned by migration; upload must remain disabled in production until that migration has been applied and verified.



## Persistent folder hierarchy — implementation update

A new `document_folders` table now models real filing folders independently of document categories. Each folder belongs to a firm and has a filing scope: firm, client or matter. Folders can be nested under a parent folder only when the parent has the same filing scope and destination. Sibling names are unique within a filing destination, case-insensitively.

Documents now have an optional `folder_id`, protected by a firm-scoped foreign key and a database trigger that prevents placing a client or matter document in another destination's folder. Existing general firm documents are assigned to an initial firm folder based on their previous category; categories remain separate metadata. New firms receive the initial firm-level folder set through a firm creation trigger.

The Document Centre now loads persistent folders, shows them separately from categories, supports nested folder creation and renaming, filters the library by a selected folder and its descendants, and allows a document's folder to be changed independently of its category. Folder navigation now supports collapsing and expanding nested levels. Move targets are limited to the same exact filing destination, descendant folders are excluded, and the server revalidates the destination before saving. Creating a subfolder inherits the selected parent's scope and client/matter relationship, rather than guessing from unrelated page filters. Bulk filing supports folder assignment only where the selected documents share a compatible destination. Filing manifests and document-register exports now include folder and category as separate fields.

The migration `20261215160000_add_document_folder_hierarchy.sql` must be applied after the earlier client-document relationship migration. Folder creation, renaming, moving and guarded empty-folder deletion are implemented. Private object storage and the first upload path are introduced by `20261215170000_private_legal_document_storage.sql`; apply it after the folder migration. Immutable versions, signed downloads and basic secure PDF/image previews are implemented in code; advanced preview tools and document-level permissions remain future work.


## Private storage and initial upload path — implementation update

Migration `20261215170000_private_legal_document_storage.sql` provisions a private `legal-documents` bucket with a 50 MiB per-object limit and a strict allow-list of common legal document, spreadsheet, presentation, email, text and image formats. Its initial storage-object policies require active firm membership and an exact matching document record. The later `20261215190000_matter_ethical_walls.sql` migration layers restrictive policies over document, version, activity and Storage access so restricted-matter files also require owner status or an explicit matter grant. Object keys use the firm/document/version/filename layout; the version row must point to the exact object key. Public object access is disabled.

The filing queue calls a server function that validates firm membership, file extension, maximum size, client/matter ownership and folder destination before creating the document metadata row and an immutable uploading version. The browser uploads bytes to the private bucket using the authenticated Supabase client; a finalization RPC then marks the version available and atomically switches the document's current-version pointer. Failed uploads are marked failed and do not become current. Failed uploads are marked `upload_failed` rather than appearing as successfully stored files. The UI refreshes the document register after successful uploads.

The storage migration also adds non-negative file-size and MIME metadata fields and the missing folder-delete RLS policy required by the guarded empty-folder deletion operation. The storage bucket and policies are not active until the migration has been applied to the connected Supabase project. The code and migration being committed does not prove that the live database has been changed.

### Security limits still outstanding

- Matter-level ethical walls are implemented in `20261215190000_matter_ethical_walls.sql` and cover document rows, immutable versions, activity, matter folders and private Storage. This migration must be applied and tested with separate owner, granted-member and ungranted-member accounts before real restricted files are used. Per-document overrides and approval workflows are not implemented.
- Uploads use standard Supabase uploads for files up to 6 MiB and resumable TUS transfers above that threshold. Large transfers support confirmed progress, retries and resuming while the saved upload URL remains valid; expired-upload reconciliation is still outstanding.
- A failed initial upload leaves an explicit `upload_failed` document and failed version record. The detail panel offers a retry action and lets the original uploader remove any orphaned object while retaining the failed version record. Automatic abandoned-upload reconciliation remains outstanding.
- Short-lived signed downloads and inline previews for PDF, JPEG, PNG, WebP and GIF versions use private 60-second signed URLs. Office documents, TIFF, page navigation, zoom and text search are not yet supported; do not create public URLs.
- The migrations and policies require non-production cross-firm tests before real client files are enabled. Version mutation is routed through membership- and uploader-checked database functions; ordinary authenticated users cannot directly update or delete version rows.

## Proposed data model (partially implemented)

### documents

A logical document record should include:

- id, firm_id
- client_id nullable
- matter_id nullable
- folder_id nullable
- name / display name
- category or document_type
- status
- description and tags
- current_version_id nullable
- created_by, created_at, updated_by, updated_at
- archived_at nullable

Relationship rules:
- General filing: client_id and matter_id are null.
- Client filing: client_id is set and matter_id is null.
- Matter filing: both are set, and the matter must belong to that same client and firm.
- Every non-null relationship must be validated server-side against the active firm.
- The UI must distinguish a genuinely general record from a broken or unresolved relationship.

### document_folders

Persistent folder records should include:

- id, firm_id
- name
- parent_folder_id nullable
- scope_type: firm, client or matter
- client_id nullable
- matter_id nullable
- created_by, created_at, updated_at
- archived_at nullable

Folder rules:
- A folder belongs to exactly one scope.
- A matter folder must resolve to a matter and its client within the same firm.
- Parent and child folders must have the same firm and filing scope.
- Prevent cycles and duplicate sibling names after normalisation.
- Moving or archiving a folder must not delete its documents.
- Folder permissions must be checked server-side, not inferred from visibility in the UI.

### document_versions

Each version should be immutable and include:

- id, firm_id, document_id
- version_number
- opaque storage object key
- original filename, MIME type, byte size and checksum
- uploaded_by, uploaded_at
- optional version note
- malware_scan_status / availability state

A failed or abandoned upload must not become the current available version. A new version must not overwrite the previous object's storage key. This is implemented by unique version UUIDs in storage paths and the no-upsert upload option.

### document_activity

Record meaningful events such as created, uploaded, versioned, renamed, moved, categorised, status-changed, downloaded, archived and restored. Events should include firm, document, actor, timestamp and outcome. Avoid putting file contents or secrets in activity metadata.

## Security and operational requirements

- Private object storage only; never use permanent public object URLs.
- Confirm the actual storage region and the firm's data-residency requirements before provisioning.
- Validate active firm membership and role for every read and write.
- Enforce firm, client and matter relationships server-side.
- Use short-lived signed upload and download capabilities after authorization.
- Keep ordinary firm operations on the authenticated user context; do not use a service-role client for routine actions.
- Add cross-firm isolation tests for list, upload, download, move, version, archive and delete.
- Define retention, legal hold, soft archive and secure deletion before enabling permanent deletion.
- Consider malware scanning and file-type validation before making a new version available.
- Audit denied access where feasible as well as successful access.

This is a product and technical design checklist, not a claim of legal or regulatory compliance. Jurisdictional requirements must be reviewed before production use.



## Direct client filing relationship — implementation update

The document record now has a nullable `client_id` independent of `matter_id`. Existing records are backfilled from their matter's client relationship. The migration adds a firm-scoped client foreign key and a database trigger that fills a missing client relationship from the selected matter and rejects a matter/client mismatch.

The Document Centre reads the direct client relationship, supports assigning or changing a client independently of a matter in document details, and includes client relationships in filtering and bulk filing metadata updates. A matter remains optional for client-level records. General firm records have neither client nor matter.

This is a metadata and relationship improvement only. It does not create an upload path or store files. The migration `20261215150000_add_direct_client_document_filing.sql` must be applied to Supabase before this code can run against the live database. Until then, do not treat the UI as a real filing service or use it for client documents.

## Frontend development sequence

1. Refine the information architecture and distinguish folder, category, status and filing scope in the UI.
2. Make the client and matter navigation unambiguous, including general, client-only and matter-level filing.
3. Complete document integrity views for missing categories, missing matter links, missing client relationships and orphaned references.
4. Improve document detail presentation, current-version hierarchy and activity timeline placeholders without implying unavailable functionality.
5. Improve bulk filing review and per-file queue summaries.
6. Validate responsive behaviour, keyboard interaction, empty states and error states.
7. The direct client relationship is implemented as a prerequisite; persistent folders, private storage, immutable versions and signed downloads are implemented in code; permission controls remain a separate backend phase.

## Acceptance criteria before real client files are enabled

- A lawyer can identify the exact firm/client/matter/folder location of every record.
- General, client-level and matter-level filing are distinct and correctly represented.
- Category, folder and status are separate concepts.
- Every file version is immutable and traceable by version number, uploader, timestamp, filename, size and status.
- A missing or invalid relationship is visible as an integrity issue, never disguised as general filing.
- Every storage operation is authorized server-side and isolated by firm.
- Cross-firm security tests, failed-upload handling and real non-production upload/download checks pass.
- The interface accurately reports whether the file is pending, available, failed, archived or unavailable.


## Research-informed interface decisions — 14 December 2026

This section records the product research used for the first frontend redesign. The references are established legal DMS and enterprise document-library products, not a claim that LegalOS already implements their capabilities.

### Patterns adopted in the frontend

- **One working library, not a dashboard of cards.** The main experience is a persistent navigation rail beside a document register. The register owns search, filters, sorting, selection and list presentation.
- **Matter-first navigation.** Client and matter destinations remain available in the left navigation. Selecting a matter changes the central workspace to that matter's records. A future matter workspace should bring its documents, email, versions and activity together.
- **Task-oriented saved views.** Recently added, needs filing, needs review, final and archived are navigation destinations. These are filtered views over the same document records, not separate copies or duplicate folders.
- **A contextual details panel.** Selecting a document opens a right-side panel, preserving the register and its current context. The panel now brings together metadata, immutable version history, secure PDF/image preview and recent activity.
- **Adjustable list density.** Users can switch between comfortable and compact row spacing, because a lawyer reviewing a handful of files and a staff member processing hundreds need different information density.
- **Visible operational limits.** Storage availability is stated once near the library. The details panel also identifies when a preview cannot be loaded. Unavailable functions are not represented as working controls.
- **Search and filters remain explicit.** Search currently covers loaded document names, client names, matter names/references, categories, status and record IDs. Full-text and OCR search are future capabilities and must not be implied by the current search field.

### Current frontend scope and limitations

The 14 December 2026 frontend pass:

- Removes the large intake hero, summary metric cards and duplicated filing-destination tiles.
- Reorganises the left navigation around library tasks, categories, clients and matters.
- Adds a recently-added view based on the document record's creation date (last 30 days); it is not a last-opened activity view.
- Adds a compact/comfortable density control to the list.
- Removes the redundant per-row View action; the document name opens the contextual details panel.
- Changes document details from a centred modal to a right-side panel and adds secure inline preview for supported PDF and image formats; advanced viewer tools remain future work.
- Consolidates the storage warning and retains clear warnings in the filing flow.

The following remain intentionally unavailable until the relevant backend capability exists:

- Per-document and per-folder role permissions beyond active firm membership.
- Malware scanning, content inspection, OCR and full-text search.
- Storage usage reporting, quotas and resumable large-file uploads.
- Per-user favourites, recently opened history, private documents, trash/restore and saved custom views.
- Full-text search, OCR, search-result excerpts/highlighting, email filing, document activity timeline, locking and access-control editing.

Do not add navigation destinations for these unavailable functions as if they work. Do not substitute browser-only state for persistent firm data without clearly labelling it.

### Further interface work recommended

1. **True matter and client workspaces:** a dedicated context header, folder tree, document register and contextual details panel. The selected client/matter should remain visible while navigating its folders.
2. **Document preview:** a first-class preview canvas with page navigation, zoom, text search, rotate and download controls when the file service supports them. Preview failure needs a useful recovery state rather than a blank panel.
3. **Metadata profile:** distinguish filing location, document type/category, lifecycle status, author, received date, version, size, tags and responsible lawyer. Support firm-configurable visible columns and inline metadata editing.
4. **Version and activity panels:** show a compact version list with version number, uploader, timestamp and note; provide a chronological activity list with actor, action, time and outcome.
5. **Advanced search:** combine full-text/OCR matches with structured filters. Search results should show a short matching excerpt and highlight the matched term. Results must be security-trimmed before display; even exposing the title of an inaccessible matter document can disclose confidential information.
6. **Filing queue:** retain per-file review, but add a clear folder destination, client/matter inheritance, metadata validation, duplicate review and per-file success/failure once uploads exist.
7. **Bulk operations:** move, copy, categorise, status update, archive and export, with explicit confirmation for destructive or cross-scope actions.
8. **Saved views and personal shortcuts:** add favourites and recent documents only when the user-specific state and activity history are persistent and permission-aware.
9. **Responsive and accessible behaviour:** keyboard-operable navigation, table selection, focus management in the details panel, clear loading/error states, and a mobile layout that does not turn the sidebar into an unbounded wall of records.

### Research references

- [Clio — Get Started with Documents](https://help.clio.com/hc/en-au/articles/55085715266587-Get-Started-with-Documents): navigation across recent, starred, private, firm, contact and matter documents; list/tree views; configurable columns.
- [Clio — Manage Documents](https://help.clio.com/hc/en-au/articles/14983923587867-Manage-Documents-in-Clio): editing document profiles, moving files, bulk operations, locking and private document areas.
- [Microsoft — UX Updates in SharePoint Document Libraries](https://techcommunity.microsoft.com/blog/spblog/ux-updates-ai-actions--forms-in-document-libraries/4466700): breadcrumb navigation, prominent saved views, removable active-filter chips and view configuration.
- [Microsoft — Modern Lists and Libraries](https://learn.microsoft.com/en-us/sharepoint/dev/solution-guidance/modern-experience-customizations-customize-lists-and-libraries): metadata editing in context, column grouping, sorting, filtering and preview/details.
- [iManage — Work Interface Foundations](https://registration.imanage.com/pages/imanage-work-interface-foundations): side navigation, recent/my/checked-out documents, favourites and contextual item actions.
- [iManage — What's New in Work](https://docs.imanage.com/cloud/work-web-help/en-US/What%27s_new_in_iManage_Work.html): compact version panels, multiselect, activity timeline and search improvements.
- [NetDocuments — New NetDocuments Experience](https://www.netdocuments.com/en-au/blog/the-new-netdocuments-experience-is-now-available-to-every-customer/): matter-centric workspace, document preview, versions, history, recent/favourite views, adjustable list density and multi-document actions.
- [NetDocuments — Folders, Filters and Saved Searches](https://support.netdocuments.com/s/article/4409697998619): distinctions between physical folder structures, metadata-driven filters and saved searches.
- [MATTEROOM — Choosing Legal Document Management Software](https://www.matteroom.com/resources/how-to-choose-legal-document-management-software): matter-centric filing, versioning, search, ethical walls, retention and migration criteria.

These references inform interaction design. They do not replace jurisdiction-specific legal, privacy, retention or security review.


## Frontend refinement pass 2 — 14 December 2026

The second pass concentrates on navigation context and predictable filtering. It remains frontend-only.

### Implemented

- Client navigation can expand to show the client's matters as a nested tree. A matter is reachable either from its client or from the global matter index.
- Selecting a matter expands its parent client in the tree when the relationship is known.
- A selected client/matter context strip identifies the current client and matter, and shows counts for the currently loaded records. Client context explicitly notes that the current records are associated through matters.
- Selecting a new library view, client, matter or category clears unrelated filters so a stale search or status filter cannot silently make the destination look empty.
- Active search, category view, status, category and date filters can be removed individually.
- The document register supports sorting by name, client, matter, category, status and date.
- Records without a matter are labelled **No matter linked**, not **General filing**. A direct client relationship now distinguishes client-only documents from genuinely general firm records.
- Matters without a client relationship remain reachable from the global matter list. Selecting one no longer applies an unrelated “unassigned document” filter.

### Still constrained by current records

The client tree is a client-to-matter relationship navigator, not a persistent folder hierarchy. The client document count includes both client-only records and records associated through matters. The counts in navigation/context are based on records currently loaded by the frontend; they are not a claim that every older record has been loaded.

### Next frontend work

- Provide a clear "matter not found in loaded records" state when a selected matter is beyond the loaded page range.
- Improve client/matter sidebar search so it can surface matching matter nodes without requiring a separate global index.
- Add a controlled column chooser and keep the chosen density/columns as user preferences once a preference persistence strategy is agreed.
- Add explicit folder-location breadcrumb only after a real folder model exists. Category views must remain clearly identified as categories.
- Improve keyboard focus and screen-reader announcements for the side panel, client tree and selection actions.


### Additional register refinements

The second pass also adds:

- A client-to-matter expandable navigation tree, with a separate all-matters index for quick lookup.
- Client selection expands the client's matter branch; selecting a matter from either navigation route uses the same filter-reset behaviour.
- A client context header identifies the selected client. Client-only documents and matter-linked documents are represented independently through the document's direct client relationship and optional matter relationship.
- Removable active-filter chips for search, category view, status, category and date range.
- Additional register sort orders: matter, category and status.
- Cross-page selection of all matching loaded records, in addition to selecting the current page. The UI states that the selection is limited to loaded records.
- Correct handling for matters that have no client relationship; selecting them does not apply a conflicting client/unassigned filter.


### Category and location separation in document details

The detail panel now labels its breadcrumb-like line as **Document relationships**. It shows the firm library, the client relationship when it can be inferred, and the matter relationship. It no longer places the category at the end of a path and therefore no longer implies that a category is a persistent folder. The category remains a separate metadata field. A true folder location must wait for a persistent folder model.


### Register preferences and category language

- The list view now has a column chooser for client, matter, category, status and date added. The document name and selection control remain fixed.
- Column preferences are stored locally in the current browser/device only. They do not sync between staff members or devices and are not firm-wide settings.
- The filing preview labels its default classification as **Default category**, not a folder destination.


### Filing integrity navigation

The library now exposes dedicated record-check views for uncategorised documents, matters without a client relationship, and orphaned matter references. The latter two counts remain in a loading state until all accessible document pages and the corresponding matter relationship metadata are available; incomplete data is not presented as a zero count.


### Integrity review loading behaviour

The missing-client and orphaned-matter views use matter client/existence metadata returned with each authorised document page by the RLS-aware `search_firm_documents` RPC. Once migration `20261217220000_document_matter_integrity_metadata.sql` is applied, the UI no longer downloads the entire matter directory solely for these checks. Until then, the capability marker is absent and the UI safely falls back to loading the full matter directory. In either mode, errors and retry actions remain visible rather than presenting incomplete counts as final.


## Frontend refinement pass 3 — saved views and matter context

### Saved document views

The register now supports named saved views. A saved view captures the current search, category view, client/matter scope, status, category, sort order, quick view, recent-only flag, date range and filing scope.

- Saved views can be created, applied, updated and deleted from the register.
- The active saved view is marked as modified when its filters no longer match the saved definition.
- Saving under an existing name updates that view rather than creating duplicate names.
- Saved views are stored locally and scoped by firm ID. They are personal to the browser/device; there is no cross-device or firm-wide synchronisation.
- Saved views contain filter definitions, not document copies, permissions or access grants.

### Related matter records

The document detail view now lists up to six other loaded documents associated with the same matter. Selecting a row opens that document's details directly. The list is sorted newest first and clearly indicates that it only covers currently loaded records when older pages remain.

This provides a useful way to move around a matter's document set while keeping folder navigation metadata-backed and inline preview limited to supported PDF and image formats.


### Per-firm display preferences

List/card mode, comfortable/compact density and visible register columns are now stored together under a firm-specific local preference key. Preferences remain local to the current browser/device and are not synced to other staff or devices. Existing column-only preferences are read as a one-time fallback when the new preference record is first created.


## Immutable document versions — implementation update

Migration `20261215180000_immutable_document_versions.sql` introduces a firm-scoped `document_versions` table, current-version pointer and legacy version-1 backfill. New file objects use unique paths under `firm/document/version/filename`; storage insert/read rules resolve against the version record rather than the mutable document row.

Initial uploads now create an `uploading` version before bytes are sent. A successful upload is finalized by a database function that marks that version available and atomically updates the document's current-version pointer and file metadata. A failed upload is marked failed and cannot become current. Version numbers are allocated while locking the logical document row, preventing concurrent revision uploads from receiving the same number.

The detail panel now retrieves version history and shows version number, current state, filename, size, uploader, upload date and a secure download action for each available version. It also provides an Upload new version action, a retry action for an initial failed upload and uploader-only cleanup for failed versions. Signed version downloads expire after 60 seconds. Version identity and file metadata are immutable; direct authenticated table mutations are revoked and version transitions are handled by checked database functions.

The migration must run after `20261215170000_private_legal_document_storage.sql`. Existing stored objects are backfilled as version 1. The current-version pointer remains null for records without a stored object. This code is not live until the migration has been applied.

Outstanding: automated abandoned-upload reconciliation, resumable uploads, checksums, malware scanning, advanced Office/PDF preview tools, comprehensive audit coverage, per-document permission overrides and cross-firm security tests.


## Document activity and audit history — implementation update

Migration `20261215181000_document_activity_audit.sql` adds an append-only, firm-scoped activity table. Its initial read policy is narrowed by the restrictive matter-ethical-wall policy from `20261215190000_matter_ethical_walls.sql`. Authenticated users cannot directly insert, update or delete audit records.

Database triggers record version upload initiation, successful version finalization, failed uploads and changes to document filing details (name, category, status, client, matter and folder). The secure download endpoints record creation of a short-lived signed download link; this is deliberately described as link creation, not proof that the recipient completed the download. Failed-file cleanup records the cleanup event while preserving the failed version record.

The document detail panel now displays the latest 100 events with actor, timestamp, action and relevant summary. Preview-link creation is audited by the separate `20261215181100_secure_document_previews.sql` migration. Activity is refreshed after uploads, revisions, filing changes, downloads and cleanup.

This migration depends on the private-storage and immutable-version migrations being applied first. The audit history does not yet capture every possible administrative or storage action: folder changes, permission changes, document deletion, failed download attempts and direct storage access outside the application are not comprehensively audited. Production use still requires independent security review and cross-firm access tests.


## Secure inline preview — implementation update

Migration `20261215181100_secure_document_previews.sql` adds a dedicated audit event for preview-link creation. The server endpoint checks active firm membership, verifies the selected immutable version is available and restricts previews to PDF, JPEG, PNG, WebP and GIF. It creates a 60-second signed URL without a download disposition; no public storage URL is used.

The version history now offers Preview for supported formats. The detail panel renders PDFs in an embedded viewer and images in a contained preview surface. The preview can be refreshed to obtain a new signed URL and closed without leaving the document. Preview-link creation appears in the activity history.

This is a basic browser preview, not a full document viewer. Office formats, TIFF, page navigation, zoom, rotation, in-preview text search, annotation and watermarking remain future work. The migration depends on the document activity audit migration.


## Matter-level confidentiality and ethical walls — implementation update

A first matter-level access-control layer is now present in the codebase. The migration `20261215190000_matter_ethical_walls.sql` adds an opt-in restriction flag to matters and explicit user grants. Existing matters default to unrestricted, preserving the previous firm-wide access model until an owner changes the setting.

When a matter is restricted:
- Active firm owners retain access.
- Other active members need an explicit matter grant.
- The database applies restrictive RLS policies over matters, matter documents, document versions, document activity, matter folders, tasks, communications, invoices and invoice payments.
- Private Storage object access is also checked against the parent document's matter access.
- The privileged document-version and audit RPCs re-check matter access rather than relying only on client-side checks.
- Owners can manage the restriction and authorised team members from the matter directory. A matter can be restricted to owners only. Restricted matters are labelled in the directory.
- Owners can review the recent restriction and grant-change history, including who made each change and when.
- Restriction and grant changes are written to a separate matter access activity table.

The migration and interface are committed but are not applied to the live Supabase project from this workflow. Do not use this as a production security guarantee until the complete migration chain has been applied and tested with separate owner, authorised-member and unauthorised-member accounts.

### Security validation still required

- Test direct PostgREST reads and writes for every protected table using an unauthorised member.
- Test Storage upload, list, preview, download, update and delete paths for restricted and unrestricted matters.
- Test that an owner can always restore access, including when all other members have been removed.
- Test moving a document, folder, task, communication or invoice into and out of a restricted matter.
- Review generic firm audit-event visibility and any future tables that add a `matter_id`; they must inherit the same ethical wall.
- Review secondary relationships (for example client-wide notes, client contacts and calendar items) before treating the ethical wall as comprehensive.
- Confirm that membership suspension or revocation immediately removes access.
- Test with at least two firms to confirm cross-firm isolation.

This is an initial matter-level wall, not yet a full ethical-screening or conflict-management system. It does not yet provide temporary access, expiry dates, emergency/break-glass access, per-document overrides or approval workflows.


## Document descriptions and tags — implementation update

Each document now stores an optional description and up to 20 tags. The filing form applies its batch description and tags to each uploaded document; tags are trimmed, de-duplicated case-insensitively and limited to 40 characters. Document details can display and edit these fields independently of folder, category and status. They are persisted on document records and included in the append-only metadata-change activity history. The CSV filing manifest remains available.

Migration `20261216110000_document_descriptions_and_tags.sql` adds these fields and extends the document activity audit. Apply it after the existing document migrations before using these fields against Supabase.


## Privileged version RPC ethical-wall hardening

Migration `20261216120000_document_version_ethical_wall_rpc_hardening.sql` closes a gap in the SECURITY DEFINER upload lifecycle functions. These functions bypass ordinary table RLS, so checking firm membership alone was not sufficient when a matter became restricted during an upload or a caller attempted a direct RPC request. Version creation, finalisation, failure marking and failed-object cleanup now independently check `can_access_document` for the parent matter. They also lock the parent document and take a shared lock on its matter row before finalising state changes. The owner-only matter-access function takes an update lock on that same matter row, so an access change and a version finalisation are serialised rather than racing each other. Function execution is explicitly restricted to authenticated users. This is defence in depth alongside the restrictive document, version and Storage RLS policies. Apply this migration after `20261215190000_matter_ethical_walls.sql` and before real restricted-matter files are used.


## Per-file filing metadata — implementation update

The multi-file filing queue supports an individual description and tag set for every selected file, alongside the existing per-file category and status. Batch-level description and tags remain available as defaults, and each file can override them independently. The filing manifest reflects each file's effective metadata. This avoids assigning one generic description or tag set to an entire mixed evidence bundle.

## Resumable large-file transfers — implementation update

The upload client now uses ordinary Supabase Storage uploads for files up to 6 MiB and the TUS resumable protocol for larger files. Large files are sent in 6 MiB chunks to the project's direct Storage hostname. The client reports confirmed byte progress, retries transient network/server failures, asks Storage for its confirmed offset before continuing, and keeps the upload URL available so the same queued file can resume after a temporary interruption. This path is used for both first-time document uploads and new immutable versions. A paused transfer keeps its version in the uploading state and its filing-queue record so the user can retry the same file. The version history also exposes a Resume upload action to the original uploader, allowing recovery after a page reload by selecting the original file again; permanent failures still move the version to failed.

The configured bucket limit remains 50 MiB. This is deliberately not raised in code: Supabase also applies a project-wide limit, and the Free plan cannot exceed 50 MB. Larger legal bundles require confirming the project's plan and global Storage limit first, then changing the bucket and database validation together. Resumable transfer improves reliability; it does not itself increase the account's allowed file size. TUS upload URLs are temporary and expire. Recovery is available while the saved upload URL remains valid; automatic reconciliation and clear handling of uploads abandoned beyond that window remain outstanding.

Supabase's current guidance recommends TUS for files above 6 MB and describes 6 MiB chunking, resumable offsets and the project-wide upload limit. See [Resumable uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads) and [Storage upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits).


## Folder hierarchy usability and integrity review — 16 December 2026

The persistent folder navigator now behaves as a collapsible tree instead of rendering every nested level at once. Folder moves offer only parent folders in the same firm/client/matter filing destination and exclude the folder itself and all descendants. The server performs a second destination check before updating; the existing database trigger remains the final authority for scope consistency and cycle prevention. Creating a subfolder inherits the selected parent folder's exact destination, and the server validates that relationship before insertion.

The full relationship-integrity review reports loading progress and exposes a retry action if required data cannot be loaded. The new RLS-aware page metadata removes the redundant full matter-directory scan after its migration is applied, but the current client-side register still loads all document pages to calculate filtered issue rows. Bounded server-side issue pages and filter-aware document pagination remain the scalability follow-up; do not treat the current document scan as suitable for arbitrarily large libraries.


Folder-tree performance and navigation follow-up: folder breadcrumb paths are now built once per folder-list update with ancestor memoisation, and move-target discovery indexes child relationships instead of rescanning the complete folder list for every descendant. Document details expose a direct folder-location link; opening it synchronises the client/matter filters to the folder's actual filing destination so the destination remains visible and the library cannot silently stay scoped to another client or matter.


Integrity-review efficiency update: the "No stored file" review loads the complete accessible document register. The "Matter missing client" and "Orphaned matter" reviews use the same document pages plus matter relationship metadata returned under RLS by the document search RPC. They load the complete matter directory only as a compatibility fallback when the metadata migration is not yet applied. Completion states and counts remain provisional until the required data is complete, and retry actions remain available when a review fails.


Folder-tree counting and filtering are now indexed from the loaded document/folder snapshots. Descendant membership is computed once for the selected folder, and document counts are aggregated through each document's ancestor chain once per data update. This avoids filtering the full document list separately for every folder row and avoids repeated linear folder lookups when checking whether a document belongs to a selected folder. Counts remain marked as provisional until the complete unfiltered document library has loaded.


The expanded/collapsed folder navigation state is saved per firm on the current device, alongside the existing local display preferences. It is not a shared firm-wide preference and does not sync across devices. Folder counts and selected-folder descendant filters are memoized from the current accessible document/folder data; counts remain provisional until the unfiltered document register has fully loaded.


The current folder's root-to-current breadcrumb is now shown in the library toolbar. Each ancestor is a navigation target, and opening one applies its actual firm/client/matter destination filter. The breadcrumb uses inline navigation semantics so it remains valid inside the toolbar's supporting text.


Filing navigation and upload continuity: opening a folder from a document record or breadcrumb automatically expands its ancestor chain, so the selected location is visible in the tree. After a folder move, the moved folder remains selected and its new parent is expanded. The Prepare filing action now inherits the current folder, client or matter destination, reducing misfiling caused by losing context between browsing and uploading. The server validates ancestry when moving folders and when creating nested folders; the existing database trigger remains the final authority. Duplicate sibling names are reported as a clear folder-level conflict rather than a raw database error.


## Document file overview clarity — 16 December 2026

The document detail panel now distinguishes three materially different states: a filing record with no stored file, an available original file, and a failed latest upload. It no longer labels every document as “Preview unavailable” when a secure preview may actually be opened from version history. Guidance is based on the current MIME type and only advertises inline preview for PDF, JPEG, PNG, WebP and GIF. When a later upload fails, the panel explicitly explains that an earlier available version may still be present in version history. This is presentation guidance only; file availability and access remain determined by the version records and server-side authorization.


## Preview lifecycle and version identity — 16 December 2026

Opening another document or closing the detail panel clears the previous signed preview URL from the active UI state. This avoids leaving an unrelated document preview attached to a newly selected record. The preview heading also identifies the exact version number, whether it is current or historical, and its upload date; the short-lived signed-link expiry remains visible. On narrow screens, version actions stack into full-width controls so Preview, Download, Resume and cleanup actions remain practical without horizontal crowding. These are UI lifecycle and presentation safeguards, not replacements for server-side authorization or signed URL expiry.

## Register refinement — file-size awareness

The document register now exposes recorded file size as a configurable column, includes it in document cards, and supports ascending file-size sorting. Records without a stored size remain explicitly unknown rather than being represented as zero-byte files. Filtered CSV exports also include the exact recorded size in bytes, leaving unknown sizes blank. This is useful for spotting large files and reviewing storage-heavy matter folders, but it is not a storage quota or capacity report: the current interface does not calculate bucket usage, deduplicate physical storage, or report remaining capacity.
