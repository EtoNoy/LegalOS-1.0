# LegalOS document centre — product and information architecture

Status: product design specification. This document does not implement database, storage, upload or permission changes.

## Product objective

The document centre should become the firm's dependable source of truth for legal files. A lawyer should be able to locate the right file quickly, understand exactly which client and matter it belongs to, see whether it is current, and know who changed or accessed it.

The experience must never imply that a file is safely stored when LegalOS only has a metadata record.

## Core design decisions

### 1. Separate filing location from document classification

These are different concepts and must not share one field:

- **Filing location** answers where the document lives: firm library, general firm filing, a client file, or a matter file, optionally inside a nested folder.
- **Category / document type** answers what the document is: correspondence, court document, evidence, contract, costs disclosure, invoice, identity document, and so on.
- **Status** answers where it is in its lifecycle: draft, received, under review, approved/final, archived.

The current frontend uses the category value as its folder view. That is acceptable for a metadata-only prototype, but persistent folders should be a separate model before real storage is introduced.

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

The document detail view should make the current version unmistakable and provide a chronological version history, including who uploaded each version and when.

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

The current queue is a local preview only. Its per-file choices must be described as unsaved until a real upload workflow exists.

## Proposed data model (design only)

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

A failed or abandoned upload must not become the current available version. A new version must not overwrite the previous object's storage key.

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

## Frontend development sequence

1. Refine the information architecture and distinguish folder, category, status and filing scope in the UI.
2. Make the client and matter navigation unambiguous, including general, client-only and matter-level filing.
3. Complete document integrity views for missing categories, missing matter links, missing client relationships and orphaned references.
4. Improve document detail presentation, current-version hierarchy and activity timeline placeholders without implying unavailable functionality.
5. Improve bulk filing review and per-file queue summaries.
6. Validate responsive behaviour, keyboard interaction, empty states and error states.
7. Only after the design is approved, plan the Lovable-managed schema and private storage implementation separately.

## Acceptance criteria before real client files are enabled

- A lawyer can identify the exact firm/client/matter/folder location of every record.
- General, client-level and matter-level filing are distinct and correctly represented.
- Category, folder and status are separate concepts.
- Every file version is immutable and traceable.
- A missing or invalid relationship is visible as an integrity issue, never disguised as general filing.
- Every storage operation is authorized server-side and isolated by firm.
- Cross-firm security tests, failed-upload handling and real non-production upload/download checks pass.
- The interface accurately reports whether the file is pending, available, failed, archived or unavailable.
