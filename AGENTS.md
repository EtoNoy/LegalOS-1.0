<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Commits you push
> to the connected branch sync back to Lovable and show up in the editor.
> Keep the branch in a working state. Never rewrite published history by
> force-pushing, rebasing, amending, or squashing commits that have already
> been pushed.

## Tool ownership and generated files

- GitHub is the primary source of truth for application code and database
  changes. Do not require Lovable to author schema changes.
- Do not edit files whose header says they are automatically generated.
  Regenerate them using the project's documented generator instead.
- Keep model calls on Lovable's gateway when the application uses it, and keep
  `LOVABLE_API_KEY` out of browser code.
- Lovable-provided connectors use the connector gateway and may require
  `LOVABLE_API_KEY`. When Lovable does not provide a connector, users may
  bring their own key and store it in the appropriate secret manager.
- Never put secret values in the repository, source code, migrations, logs,
  fixtures, or documentation. Secrets are configured in the deployment
  environment or the provider's secret manager.

## Database and migration rules

- Database schema changes are authored and reviewed in this repository,
  normally as new timestamped files under `supabase/migrations/`.
- Never edit, rename, delete, or reorder a migration that may already have
  been applied to any shared or production database. Make a new forward-only
  migration to correct or extend the schema.
- Before writing a migration, inspect the existing schema, policies, functions,
  triggers, constraints, indexes, and related application code. Avoid
  duplicating objects or making assumptions about production state.
- Treat tenant isolation and ethical walls as security boundaries. Every new
  table, view, function, storage policy, and RPC must be reviewed for firm
  scoping, active membership, role permissions, and matter-level access.
  Enable and configure RLS where appropriate; never rely on client-side checks
  for authorization.
- PostgreSQL permissive RLS policies are combined with OR, not AND. Every
  policy that can authorise a command must independently enforce the complete
  firm, role, uploader/status, and matter-access conditions for that command.
  Avoid broad `FOR ALL` policies alongside narrower command-specific policies
  on sensitive tables or Storage objects; they can silently bypass the narrower
  rules. Review the complete policy set for each table, not one policy at a time.
- For SECURITY DEFINER functions, set a safe search_path, fully qualify
  referenced objects where practical, validate the caller and tenant access
  inside the function, and grant execution only to the intended roles.
- A matter-bound SECURITY DEFINER write must lock the parent matter row `FOR SHARE`
  before checking `can_access_matter` and retain that lock until the write commits.
  Matter restriction/grant administration locks the same row `FOR UPDATE`, so
  access revocation serializes with the write. Re-read mutable child rows after
  acquiring locks and follow one documented lock order (documents -> matters ->
  document versions for document-version mutations; invoice -> matter for billing).
  Direct RLS-protected writes to matter-bound tables need an equivalent BEFORE-write
  lock/access trigger: RLS checks alone do not serialize with matter restriction
  changes. Lock old/new matter rows in deterministic order when a row is moved.
- Prefer transactional database operations for workflows that must succeed or
  fail as a unit. Add constraints and indexes that support the intended
  invariants and query patterns.
- Make migrations safe to apply in sequence to a clean database. Do not claim
  a migration has been applied to staging or production unless that has been
  explicitly verified.
- Update generated database types using the repository's established
  generation process; do not hand-edit generated type output.
- Add or update tests for authorization, tenant isolation, invalid input,
  failure paths, and important transactional invariants. Run the available
  test suite, typecheck, and production build after changes.
- Document operational steps that cannot be verified from the repository,
  including required migration application, storage configuration, secrets,
  and external provider setup. Never imply an external change has happened
  merely because its code or migration was committed.
<!-- LOVABLE:END -->

## Product direction — small-firm clarity first

- The initial target customer is an Australian law firm with **1–3 practising lawyers**. Use Frontline Lawyers as the initial workflow-validation environment, not as a reason to hard-code firm-specific assumptions into shared product behaviour.
- LegalOS must cover the essential needs of a small practice: clients and enquiries/CRM, matters, documents, tasks, calendar, communications, time and billing. Prefer completing and connecting existing capabilities over adding another module.
- **Clarity, organisation and ease of use are primary product requirements.** Every feature should use plain language, clear record context, predictable interaction patterns, useful defaults, helpful empty/error states and an obvious next action.
- Keep the interface simple without removing necessary functionality. Progressive disclosure is preferred to hiding important capabilities or presenting every advanced option at once.
- Before substantial UI changes, inspect the actual existing route, component, domain functions and tests. Do not redesign from a screenshot or assumption alone.
- Validate common lawyer workflows end to end and, where possible, with a real small-firm user. Automated tests and source inspection do not prove usability.
- Do not optimise for enterprise departments, large-firm hierarchies or hypothetical scale at the expense of the 1–3 lawyer experience. Preserve extensibility only where it does not burden the initial product.
- Trust accounting is a distinct specialist capability; do not imply that ordinary invoicing and payment recording provide trust-accounting support.
- Keep the master vision as the long-term strategic reference. Translate day-to-day product decisions through docs/PRODUCT-BLUEPRINT.md and docs/DEVELOPMENT-ROADMAP.md.
## Application architecture
- Keep the shared workspace in the authenticated layout and give each department its own typed route so navigation and page metadata remain independent.
- Keep synthetic records in a browser-safe data module and integrations in a separate catalogue so real services can replace the foundation without rewriting presentation.
- All application pages are under the client-only authenticated pathless layout; public sign-in and recovery remain outside it to avoid refresh redirect loops.
- Firm operations use authenticated TanStack server functions and RLS; never use a service-role client for ordinary firm reads or writes.
- Tenant-scoped roles are stored separately from profiles in firm_memberships; active membership is evaluated by the database on every operation.
- Synthetic directory editing is isolated to the explicitly labeled sample workspace; real record lists read only the selected firm.

## Project-specific working protocol

- Before substantial work, read `docs/DEVELOPMENT-HANDOVER.md`, `docs/ARCHITECTURE.md`, `docs/PRODUCT-BLUEPRINT.md` and the relevant roadmap section. Read the master vision as a strategic reference only; do not edit it during ordinary development.
- Inspect the existing routes, components, domain functions, SQL objects, migrations and tests before proposing changes. Search for existing implementations and extend them rather than duplicating features.
- The product owner prefers direct, focused commits to `main`. Keep the branch buildable and do not create branches or pull requests unless requested or required by a tool constraint.
- The product owner has given standing permission to make necessary Supabase backend/schema changes alongside repository work. Apply forward-only migrations when required, verify the live result, and keep the repository migration ledger aligned. Do not pause for routine confirmation of an ordinary, necessary migration.
- This standing permission does **not** authorise paid-plan upgrades, purchases, new recurring charges, public publishing, destructive data deletion, irreversible service changes or unrelated account/organisation changes. Obtain explicit approval for those.
- Current connected Supabase project is `lxrairlqtdyfdoasuytw`; verify its current state rather than relying on this identifier or the handover alone. The reported region is `ap-northeast-1`; do not use it for real client data or claim Australian data residency without an approved residency decision.
- Never edit, delete or reorder an applied migration. Add a new forward-only migration. After applying, immediately compare the actual Supabase ledger version with the repository filename; if the migration runner assigned a different timestamp, align the filename once to that exact applied version before further work. Never change the migration contents or version after that alignment. Check for duplicate 14-digit migration prefixes.
- If a separate staging/test Supabase project is available, apply and test there first. If it is not available, record that limitation and use extra review and targeted verification before applying a necessary production migration.
- After schema changes, verify the live migration ledger, policies/functions and affected application workflow. A successful SQL migration alone does not prove the feature is correct.
- Run `bun run test`, `bun run build` and `bun run lint`; run the repository's TypeScript check/CI workflow as well. Inspect the latest GitHub Actions result for the exact final commit.
- Add or update regression tests, especially for cross-firm isolation, roles, ethical walls, invalid input, idempotency, transactional invariants and failure/recovery paths.
- Do not mark a feature production-ready solely because its UI exists or its migration is committed. Distinguish implemented, deployed, tested and production-ready.
- At the end of every substantial session, update `docs/DEVELOPMENT-HANDOVER.md` with the final commit, changed files, tests/CI, live Supabase state, migrations applied, risks and next priorities.
- Keep `DEVELOPMENT-STATUS.md` as a historical log if needed; the current operational snapshot is `docs/DEVELOPMENT-HANDOVER.md`.
## Fresh-session continuation

- When the user says "Continue with LegalOS", "continue" or "C", follow the repository's `CONTINUE-LEGALOS.md` playbook. Treat it as the mandatory session-start and end-of-session workflow.
- The playbook requires fresh inspection of the current `main` branch, actual source code, tests, migrations, latest CI and live Supabase state; do not rely on chat memory or stale handover claims.
- Choose and execute the next justified development task without asking the user to reselect work when the repository and roadmap provide enough direction.
- At the end of every substantial session, update the development handover with verified outcomes and next priorities, then verify the final commit.
