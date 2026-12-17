import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217250000_fix_initial_document_upload_extension_parsing.sql'),
  'utf8',
);

describe('initial document upload extension parsing', () => {
  it('uses final-extension extraction rather than the broken doubled-backslash regex', () => {
    expect(migration).toContain('substring(btrim(_filename) from');
    expect(migration).toContain("from '\\\\.([^.]+)
    expect(migration).not.toContain('regexp_replace(btrim(_filename)');
    expect(migration).toContain('set search_path = pg_catalog, public, pg_temp');
  });

  it('retains membership, client, matter, folder and metadata checks', () => {
    for (const check of [
      'auth.uid() is null',
      'public.is_firm_member(_firm_id)',
      'public.can_access_matter(_matter_id)',
      'public.valid_document_tags',
      'public.create_document_version',
      'from public.clients',
      'from public.document_folders',
      '_file_size > 52428800',
      'The file extension and permitted document type do not match.',
    ]) expect(migration).toContain(check);
  });
});");
    expect(migration).not.toContain('regexp_replace(btrim(_filename)');
    expect(migration).toContain('set search_path = pg_catalog, public, pg_temp');
  });

  it('retains membership, client, matter, folder and metadata checks', () => {
    for (const check of [
      'auth.uid() is null',
      'public.is_firm_member(_firm_id)',
      'public.can_access_matter(_matter_id)',
      'public.valid_document_tags',
      'public.create_document_version',
      'from public.clients',
      'from public.document_folders',
      '_file_size > 52428800',
      'The file extension and permitted document type do not match.',
    ]) expect(migration).toContain(check);
  });
});