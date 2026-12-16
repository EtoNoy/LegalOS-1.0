-- Restore the authenticated Data API privileges required by the CRM pipeline UI.
-- Row-level security remains the authority for firm-level access:
--   * active firm members may SELECT pipelines
--   * firm owners may INSERT, UPDATE, and DELETE pipelines
-- Do not grant anonymous access.

REVOKE ALL PRIVILEGES ON TABLE public.crm_pipelines FROM anon;
REVOKE ALL PRIVILEGES ON TABLE public.crm_pipelines FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.crm_pipelines
  TO authenticated;

NOTIFY pgrst, 'reload schema';
