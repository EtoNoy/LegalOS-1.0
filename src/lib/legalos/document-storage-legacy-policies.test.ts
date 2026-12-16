import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216210000_remove_legacy_document_storage_policies.sql'),
  'utf8',
);

describe('Legacy document storage policy removal', () => {
  it('drops the permissive policy names created by the immutable-version migration', () => {
    expect(migration).toContain('drop policy if exists "Firm members can read private legal document versions" on storage.objects');
    expect(migration).toContain('drop policy if exists "Firm members can upload private legal document versions" on storage.objects');
    expect(migration).toContain('drop policy if exists "Firm members can delete failed private legal document versions" on storage.objects');
  });

  it('fails clearly if the replacement version-aware policies are not installed', () => {
    for (const policy of [
      'Firm members can read private legal documents',
      'Firm members can upload private legal documents',
      'Firm members can replace private legal documents',
      'Firm members can delete private legal documents',
    ]) {
      expect(migration).toContain(`policyname = '${policy}'`);
    }
  });
});
