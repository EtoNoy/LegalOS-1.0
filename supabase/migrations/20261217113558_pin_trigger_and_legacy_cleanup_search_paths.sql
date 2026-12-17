-- Pin remaining SECURITY DEFINER trigger and legacy cleanup routines to an empty search_path.
-- These function bodies use schema-qualified application objects; pg_catalog built-ins
-- remain available implicitly. This migration changes no function bodies or EXECUTE grants.
-- Deployed to the connected LegalOS Supabase project on 17 December 2026.

alter function public.capture_document_details_activity()
  set search_path = '';

alter function public.capture_document_version_activity()
  set search_path = '';

alter function public.capture_matter_time_entry_activity()
  set search_path = '';

alter function public.create_default_crm_pipeline_for_firm()
  set search_path = '';

alter function public.handle_new_user()
  set search_path = '';

alter function public.write_audit_event()
  set search_path = '';

alter function public.mark_failed_document_version_cleaned(uuid, uuid)
  set search_path = '';

alter function public.record_failed_document_file_removal(uuid, uuid)
  set search_path = '';
