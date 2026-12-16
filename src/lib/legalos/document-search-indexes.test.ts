import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063713_document_search_trigram_indexes.sql'),
  'utf8',
);

describe('Document search indexes', () => {
  it('enables trigram indexing for every ILIKE metadata lookup used by document search', () => {
    expect(migration).toContain('create extension if not exists pg_trgm');
    expect(migration).toContain('set search_path = public, extensions');
    for (const indexName of [
      'documents_name_search_trgm_idx',
      'documents_description_search_trgm_idx',
      'documents_category_search_trgm_idx',
      'clients_name_search_trgm_idx',
      'matters_title_search_trgm_idx',
      'matters_reference_search_trgm_idx',
      'document_folders_name_search_trgm_idx',
    ]) {
      expect(migration).toContain(indexName);
    }
    expect(migration.match(/using gin/g)).toHaveLength(7);
    expect(migration).toContain('gin_trgm_ops');
  });
});
