-- Pin high-impact SECURITY DEFINER helpers to an empty search_path.
-- All referenced relations/functions in these bodies are schema-qualified; pg_catalog
-- remains implicitly available for built-in operators and functions.
-- This is repository-only until reviewed and applied to a non-production database.

alter function public.can_access_matter(uuid)
  set search_path = '';

alter function public.can_access_document(uuid, uuid)
  set search_path = '';

alter function public.public_intake_firm(uuid)
  set search_path = '';

alter function public.submit_public_enquiry(uuid, text, text, text, text, boolean, text)
  set search_path = '';

alter function public.calendar_feed_events(text)
  set search_path = '';
