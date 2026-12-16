import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063729_audit_document_description_and_tag_changes.sql'),
  'utf8',
);

describe('Document filing metadata audit', () => {
  it('records description and tag edits without putting their contents into the audit log', () => {
    expect(migration).toContain("old.description is distinct from new.description");
    expect(migration).toContain("jsonb_build_array('description')");
    expect(migration).toContain("old.tags is distinct from new.tags");
    expect(migration).toContain("jsonb_build_array('tags')");
    expect(migration).toContain("jsonb_build_object('changed_fields', changed_fields)");
    expect(migration).not.toContain("jsonb_build_object('description'");
    expect(migration).not.toContain("jsonb_build_object('tags'");
  });

  it('keeps all existing audited filing fields and replaces the trigger with the complete field set', () => {
    for (const field of ['name', 'category', 'status', 'client_id', 'matter_id', 'folder_id']) {
      expect(migration).toContain(`old.${field} is distinct from new.${field}`);
    }
    expect(migration).toContain('after update of name, category, description, tags, status, client_id, matter_id, folder_id');
    expect(migration).toContain('execute function public.capture_document_details_activity()');
    expect(migration).toContain('revoke execute on function public.capture_document_details_activity()');
  });
});
