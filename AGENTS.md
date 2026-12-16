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
- For SECURITY DEFINER functions, set a safe search_path, fully qualify
  referenced objects where practical, validate the caller and tenant access
  inside the function, and grant execution only to the intended roles.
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

## Application architecture
- Keep the shared workspace in the authenticated layout and give each department its own typed route so navigation and page metadata remain independent.
- Keep synthetic records in a browser-safe data module and integrations in a separate catalogue so real services can replace the foundation without rewriting presentation.
- All application pages are under the client-only authenticated pathless layout; public sign-in and recovery remain outside it to avoid refresh redirect loops.
- Firm operations use authenticated TanStack server functions and RLS; never use a service-role client for ordinary firm reads or writes.
- Tenant-scoped roles are stored separately from profiles in firm_memberships; active membership is evaluated by the database on every operation.
- Synthetic directory editing is isolated to the explicitly labeled sample workspace; real record lists read only the selected firm.
