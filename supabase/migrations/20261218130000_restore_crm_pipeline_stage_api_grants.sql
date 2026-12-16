-- Restore authenticated Data API privileges for CRM pipeline stages.
-- Existing RLS policies continue to limit reads to firm members and
-- stage management to firm owners. Anonymous access remains disabled.

REVOKE ALL PRIVILEGES ON TABLE public.crm_pipeline_stages FROM anon;
REVOKE ALL PRIVILEGES ON TABLE public.crm_pipeline_stages FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.crm_pipeline_stages
  TO authenticated;

NOTIFY pgrst, 'reload schema';
