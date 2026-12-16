# LegalOS Settings — product and implementation design

## Purpose

Settings should be the control centre for how a legal practice configures LegalOS. Keep firm-wide configuration separate from an individual user's preferences. A preference must never silently weaken authorisation, ethical walls, auditability, retention or other legal-practice safeguards.

## Navigation model

### Firm administration (owner-gated)
- **Firm profile:** legal/trading identity, contact details, offices, logo, brand palette, correspondence details and letterhead.
- **Team & access:** membership lifecycle, role templates, invitations, delegated administration, permission presets, matter access review and access history.
- **Practice configuration:** practice areas, matter types, intake routing, matter/client statuses, custom fields, numbering and reference formats.
- **Workflows & automation:** matter templates, task checklists, event rules, approvals, assignment defaults, retry/failure handling and automation history.
- **Billing & finance:** invoice defaults, payment terms, tax configuration, payment instructions, reminders and templates. Trust accounting must remain a separate, jurisdiction-reviewed capability.
- **Client experience:** public enquiry settings, portal access, communication templates, consent and review-request controls.
- **Integrations:** provider connections, scopes, sync health, errors, disconnect/revoke controls and data ownership.
- **Security & privacy:** authentication policy, sessions, access boundaries, retention, legal holds, export/deletion approvals and privacy requests.
- **Documents & data:** filing templates, naming conventions, metadata, version defaults, retention and storage reporting.
- **Audit & compliance:** configuration change history, access events, review registers and evidence.

### Personal preferences (available to each member)
- Account identity and professional profile. Display-name editing is now saved to the authenticated user's own profile; account email remains managed by the authentication provider.
- Appearance: system/light/dark theme, accent colour and comfortable/compact density.
- Regional preferences: timezone, date format and calendar week start.
- Notifications: categories, channels, reminder lead times and quiet hours.
- Work preferences: default landing page, calendar view, list density, saved filters and editor behaviour.
- Accessibility: user-controlled reduced motion and higher contrast are now persisted locally and applied to the workspace root; system reduced-motion support remains respected. Keyboard focus visibility is strengthened in high-contrast mode.

## Current implementation

The Settings workspace currently has a firm/personal navigation split and owner-gates firm administration. Existing firm profile and membership actions remain server-backed. Team membership supports listing, adding an existing LegalOS user, searching, status filtering, role changes and suspension/revocation with confirmation. The roster highlights active owners, confirms owner assignment, disables changes to the last active owner before the database invariant is reached, and shows an owner-only recent membership audit trail.

Personal appearance and regional preferences are currently stored in browser local storage under a user-scoped key. Theme selection supports system, light and dark; accent selection supports terracotta, slate, forest and ocean; density supports comfortable and compact. Timezone and date format remain saved preferences awaiting broader date/time integration. Week-start and default calendar-view preferences are now consumed by the firm calendar, including Sunday-first month grids. Notification category toggles are saved preferences only: no email, push, SMS or scheduled delivery is implied.

The current firm role set is owner, solicitor and staff. The role guide is explanatory, not a granular permission editor. Matter-level restrictions remain separate. Do not describe adding an existing user as an email invitation.

## Product and security principles

1. Every setting must clearly state whether it is live, saved locally, awaiting backend support, or planned.
2. Firm-wide settings require firm-scoped server validation and database enforcement; hiding a control in the UI is not authorisation.
3. User preferences must be scoped to the authenticated user and eventually synchronised across that user's devices.
4. Role templates and permission presets must be enforced server-side and reviewed against matter ethical walls.
5. High-impact changes (owner promotion, suspension, revocation, policy changes, data exports and retention/deletion) need confirmation and immutable audit events.
6. Avoid settings that promise a control the underlying service does not yet implement.
7. Preserve existing records when changing statuses, categories, numbering conventions or retention defaults; settings changes must not silently rewrite historical matter data.

## Next development sequence

1. Account profile editing and professional signature, with an authenticated profile update operation.
2. Cross-device user preference persistence, with schema/RLS review and migration before rollout.
3. Team invitations, pending/expired invitation states, resend/cancel and join history.
4. Permission presets and delegated administration, designed alongside server-side policy enforcement and ethical-wall checks.
5. Apply timezone/date/week-start preferences to calendar, date display and reminders.
6. Notification rules and channel delivery only after provider, consent, retry and delivery-history design.
7. Firm branding assets and reusable letterhead/document template integration.
8. Configuration audit history and a reviewable security/access dashboard.


## Settings implementation update — 16 December 2026

The owner-only configuration foundation is now implemented in the main branch.

- A firm-scoped `firm_settings` record stores separate JSON configuration sections for branding, practice, workflows, billing, client experience, security and documents.
- A dedicated `firm_settings_history` table records the actor identity snapshot, section, previous value, new value and timestamp through a private database trigger. The trigger is not directly executable by API roles.
- Reads and writes are exposed through authenticated server functions and SECURITY INVOKER database RPCs. Row-level policies validate the active owner role for every table read/write; the configuration table has no delete permission. The audit trigger runs in a non-exposed private schema, while history is read-only to authenticated owners. Each JSON section is limited to 64 KB.
- Settings forms now provide editable fields, save states, loading and error states for all seven configuration sections.
- The Audit & compliance category displays the latest 100 configuration changes. Team membership history remains separate and owner-only.
- Firm profile, team membership, client intake, personal preferences and the integrations directory retain their existing behaviour. The profile now includes firm branding and correspondence settings.

The configuration values are deliberately not described as operational enforcement. Matter taxonomy and numbering, workflow execution, invoice defaults, review requests, authentication policies and document lifecycle rules still require integration with the relevant production modules. The security page is a policy register, not a control plane; no setting here weakens or overrides server-side authorisation, MFA, ethical walls or storage policies.

## Remaining implementation work

1. Connect practice areas, matter types, custom-field definitions and reference conventions to matter/client creation with safe handling of existing records.
2. Connect saved workflow templates to task/checklist creation, approvals, assignment, retries and an auditable automation queue.
3. Apply billing defaults to invoice creation and reminders, with jurisdiction-specific tax validation. Do not imply trust accounting support.
4. Connect document folder templates, metadata defaults and naming conventions to upload/filing flows; implement legal holds and retention as separate guarded lifecycle workflows.
5. Implement provider-specific OAuth connections and health monitoring; until then every integration remains explicitly planned and disconnected.
6. Build a server-enforced permissions model and access-review workflow alongside ethical-wall checks; do not expose a cosmetic permissions matrix.
7. Expand audit and compliance coverage to access events, data exports, policy reviews and evidence records.
8. Synchronise personal preferences across devices and apply timezone/date-format preferences consistently across every date/time surface.
9. Add firm logo/media storage and render firm branding in letterheads and generated correspondence.
10. Run the full automated test suite, TypeScript check and production build after each integration batch.
