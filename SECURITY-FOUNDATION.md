# LegalOS secure firm foundation

## Current implementation status

The LegalOS project reports its Supabase database as enabled and connected. The project uses an externally managed Supabase database, so Lovable's database query endpoint returns `database_not_managed`; that endpoint cannot inspect or administer this database. The repository's Supabase project reference is recorded in `supabase/config.toml`.

The application still has no verified production authentication flow, firm-scoped persistence, or database-enforced tenant isolation. The current interface uses synthetic browser-side records. Do not enter real client or matter information.

The repository now contains a shared, default-deny role policy in `src/lib/legalos/authorization.ts` and unit tests in `src/lib/legalos/authorization.test.ts`. These functions are policy primitives only. They are not an authorization boundary until enforced by trusted server handlers and Supabase RLS. The tests do not prove database isolation.

Follow `AGENTS.md`: do not hand-edit `supabase/migrations/` or `drizzle/`. Database schema and RLS changes must use the approved database workflow for this externally managed Supabase project, with migrations tracked and reviewed.

## Phase 1 scope

The first operational release should be deliberately narrow:

1. Firm sign-in and controlled staff invitations.
2. Firm creation and verified memberships.
3. Firm-isolated client and enquiry records.
4. Basic client and enquiry create, read, update, and archive operations.
5. Audit events for security-relevant changes.

Matters, documents, billing, payments, trust accounting, client portal access, AI, email/SMS delivery, reviews, and external integrations remain out of scope until the foundation is reviewed and tested.

## Proposed data model

- `firms`: firm identity and configuration.
- `profiles`: user profile linked to the authentication provider's user ID.
- `memberships`: user-to-firm relationship, role, status, and invitation/activation metadata.
- `clients`: firm-owned client contact and classification records.
- `enquiries`: firm-owned prospective-client enquiries and their intake status.
- `audit_events`: firm-scoped record of important actions, actor, target, timestamp, and minimal change metadata.

Every firm-owned business record must have a non-null `firm_id`. Use database-generated identifiers and timestamps. Avoid duplicating sensitive client information in audit metadata.

## Roles and authorization

Initial roles and their conservative starter permissions:

- `firm_owner`: manage firm settings, memberships, and all firm records.
- `solicitor`: read, create, update, and archive client and enquiry records; no firm or membership administration.
- `staff`: read client records and read/create/update enquiries; no client edits, archiving, firm settings, or membership administration.

The policy is centralized in `src/lib/legalos/authorization.ts`. Treat this as the initial least-privilege proposal; confirm the firm's real staff duties before production. Hiding a button or filtering a query in React is not authorization.

## Required security controls

- Require authenticated sessions for all non-public firm data.
- Verify an active membership for the requested firm on every server/database operation.
- Enforce tenant isolation in the database with row-level security (RLS), not only in application code.
- Deny access by default. A user must not read, modify, or delete another firm's records by changing an ID, URL, request payload, or client-side state.
- Prevent users from assigning themselves a firm role or changing their own membership privileges.
- Restrict membership creation and invitations to authorized firm owners.
- Keep privileged service credentials server-side only; never expose them in browser bundles.
- Store uploaded files in private storage with firm-scoped authorization and short-lived access where appropriate.
- Record security-relevant actions without copying unnecessary personal or privileged information into logs.
- Validate input on the server and use least-privilege database credentials and policies.
- Do not enable public self-registration into an existing firm.

## Verification required before real data

Automated tests must cover at least:

1. Unauthenticated users cannot access firm records.
2. A user with no membership cannot access a firm.
3. A member of Firm A cannot list, read, create, update, or delete Firm B records.
4. Changing a record ID or submitted `firm_id` cannot bypass isolation.
5. Staff cannot perform owner-only membership or firm-setting actions.
6. Suspended or revoked memberships lose access.
7. Private file access follows the same firm boundary.
8. Audit events are created for defined sensitive actions and cannot be altered by ordinary users.

Run tests against the actual database policies and server routes, not only mocked frontend functions.

## Rollout gates

- [x] Supabase database is enabled for the LegalOS project (external management confirmed; schema not yet inspected).
- [ ] Confirm the production project and environment; do not use a shared demo database.
- [ ] Confirm the role/action matrix and invitation process with the firm owner.
- [ ] Implement schema and RLS through the approved workflow for the external Supabase project.
- [ ] Implement authentication, server-side authorization, and private file storage.
- [ ] Pass cross-firm isolation and role tests against the real database.
- [ ] Review backup, recovery, retention, and incident procedures.
- [ ] Only then consider importing real firm/client data.

This checklist is an engineering plan, not a legal compliance certification or guarantee of security.
