# LegalOS foundation

## What is ready

The initial Frontline Lawyers interface includes Overview and all eleven departments, a collapsible navigation, light and dark themes, searchable sample directories, record details, CSV exports and client-facing portal previews.

All client names, matters, invoices, correspondence, appointments and performance figures are synthetic. Added records and tasks exist only during interface review and are not saved. Only the appearance preference is remembered on the device.

## How it is organised

- One shared workspace gives every page the same navigation, search and firm identity.
- Each department has its own page, keeping future development independent.
- Reusable headings, tables, charts and record details keep the application consistent.
- Sample information is separate from presentation, so real information can replace it later.
- The service catalogue is separate from the screens. Every service is explicitly planned and not connected.

The existing React and TanStack foundation is retained rather than introducing a second framework. No server functions, authentication, payment processing or database have been introduced in this stage.

## Connections still required

To connect your own Supabase project, open the Lovable project’s **Settings → General → External Supabase → Connect**. The project owner completes the connection there; it has not been completed by this foundation.

GitHub can be connected in the Lovable project’s GitHub settings. Saving code in this project does not imply that your own GitHub account is already connected.

Before real information is introduced, the next stage needs firms, user memberships and firm-owned records, with database-enforced isolation. Every firm-owned record must identify its firm, and access must be restricted to verified memberships. Secure storage, staff sign-in and permission enforcement must be implemented and tested before real client use.

Actual email, calendar, payment, review, SMS, accounting and storage integrations remain future work. Client portal access, staff invitations, security settings and notification delivery are not enabled. Trust accounting and AI features are intentionally excluded.