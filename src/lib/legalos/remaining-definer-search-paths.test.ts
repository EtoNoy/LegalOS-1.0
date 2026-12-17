import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217113558_pin_trigger_and_legacy_cleanup_search_paths.sql'),
  'utf8',
);

describe('remaining SECURITY DEFINER search paths', () => {
  it('pins every reviewed trigger function to an empty search path', () => {
    for (const signature of [
      'public.capture_document_details_activity()',
      'public.capture_document_version_activity()',
      'public.capture_matter_time_entry_activity()',
      'public.create_default_crm_pipeline_for_firm()',
      'public.handle_new_user()',
      'public.write_audit_event()',
    ]) {
      expect(migration).toContain(`alter function ${signature}\n  set search_path = '';`);
    }
  });

  it('pins legacy cleanup routines without changing function grants', () => {
    for (const signature of [
      'public.mark_failed_document_version_cleaned(uuid, uuid)',
      'public.record_failed_document_file_removal(uuid, uuid)',
    ]) {
      expect(migration).toContain(`alter function ${signature}\n  set search_path = '';`);
    }
    expect(migration).not.toMatch(/\b(revoke|grant)\b/i);
  });
});
