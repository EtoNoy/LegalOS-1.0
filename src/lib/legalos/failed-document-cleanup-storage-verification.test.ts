import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217240000_verify_storage_removal_before_cleanup.sql'),
  'utf8',
);

describe('failed document cleanup storage verification', () => {
  it('retains membership, uploader, firm, document and ethical-wall checks', () => {
    expect(migration).toContain('auth.uid() is null or not public.is_firm_member(_firm_id)');
    expect(migration).toContain('uploaded_by = auth.uid()');
    expect(migration).toContain('where id = v.document_id and firm_id = _firm_id');
    expect(migration).toContain('public.can_access_document(v.document_id, _firm_id)');
  });

  it('verifies the private Storage object is actually gone before recording cleanup', () => {
    expect(migration).toContain('from storage.objects');
    expect(migration).toContain("bucket_id = 'legal-documents'");
    expect(migration).toContain('and name = v.storage_path');
    expect(migration).toContain('The failed upload object still exists in private storage.');
    expect(migration.indexOf('from storage.objects')).toBeLessThan(migration.indexOf('set storage_cleaned_at = now()'));
  });

  it('preserves idempotent audit recording and safe search path', () => {
    expect(migration).toContain('if v.storage_cleaned_at is null then');
    expect(migration).toContain("where version_id = v.id and action = 'failed_file_removed'");
    expect(migration).toContain('set search_path = pg_catalog, public, pg_temp');
    expect(migration).not.toMatch(/service_role/i);
  });
});
