import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217160000_document_library_pagination_indexes.sql'),
  'utf8',
);

describe('Document library pagination indexes', () => {
  it('matches the firm-scoped deterministic ordering of the document and folder queries', () => {
    expect(migration).toContain('documents_firm_created_id_page_idx');
    expect(migration).toContain('(firm_id, created_at desc, id desc)');
    expect(migration).toContain('document_folders_firm_name_id_page_idx');
    expect(migration).toContain('(firm_id, name asc, id asc)');
  });
});
