import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);
const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217220000_document_search_keyset_pagination.sql'),
  'utf8',
);

describe('Document Centre server-side search', () => {
  it('uses one database search operation instead of bounded related-record lookups', () => {
    const searchHandler = source.slice(
      source.indexOf('export const getFirmDocumentPage'),
      source.indexOf('export const getFirmDocumentFolders'),
    );

    expect(searchHandler).toContain("searchRpc('search_firm_documents'");
    expect(searchHandler).toContain('_firm_id: data.firmId');
    expect(searchHandler).toContain('_before_created_at: data.before?.createdAt ?? null');
    expect(searchHandler).toContain('_before_id: data.before?.id ?? null');
    expect(searchHandler).toContain('_limit: data.limit');
    expect(searchHandler).not.toContain('.limit(1000)');
  });

  it('enforces active membership, firm scope and ethical-wall access in SQL', () => {
    expect(migration).toContain('security invoker');
    expect(migration).toContain('drop function if exists public.search_firm_documents(uuid, text, integer, integer)');
    expect(migration).toContain('public.is_firm_member(_firm_id)');
    expect(migration).toContain('public.can_access_document(d.id, d.firm_id)');
    expect(migration).toContain('d.firm_id = _firm_id');
    expect(migration).toContain('revoke all on function public.search_firm_documents');
    expect(migration).toContain('to authenticated');
  });

  it('searches document metadata and related client, matter and folder names without a row cap', () => {
    expect(migration).toContain('d.name ilike search_pattern');
    expect(migration).toContain('d.description');
    expect(migration).toContain('unnest(coalesce(d.tags');
    expect(migration).toContain('public.clients c');
    expect(migration).toContain('public.matters m');
    expect(migration).toContain('public.document_folders f');
    expect(migration).toContain('count(*)::bigint as total');
    expect(migration).toContain('(_before_created_at, _before_id)');
    expect(migration).toContain('limit _limit + 1');
    expect(migration).toContain('nextCursor');
    expect(migration).not.toContain('offset _offset');
  });

  it('escapes LIKE metacharacters so user search text is literal', () => {
    expect(migration).toContain("replace(search_term, E'\\\\'");
    expect(migration).toContain("escape E'\\\\'");
  });
});
