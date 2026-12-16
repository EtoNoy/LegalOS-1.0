import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063532_atomic_document_upload_creation.sql'),
  'utf8',
);

describe('Atomic initial document upload creation', () => {
  it('creates the document and first immutable version inside one transaction', () => {
    expect(migration).toContain('create or replace function public.create_document_with_initial_version');
    expect(migration).toContain('insert into public.documents');
    expect(migration).toContain('public.create_document_version(');
    expect(migration).toContain('returns jsonb');
  });

  it('checks active membership, matter access, filing scope and upload metadata in the database', () => {
    for (const required of [
      'public.is_firm_member(_firm_id)',
      'public.can_access_matter(_matter_id)',
      'public.document_folders',
      'public.valid_document_tags(',
      '52428800',
      'The file extension and permitted document type do not match.',
    ]) expect(migration).toContain(required);
  });

  it('restricts the privileged function to authenticated callers', () => {
    expect(migration).toContain('from public, anon');
    expect(migration).toContain('to authenticated');
    expect(migration).toContain('security definer');
    expect(migration).toContain('set search_path = public');
  });
});
