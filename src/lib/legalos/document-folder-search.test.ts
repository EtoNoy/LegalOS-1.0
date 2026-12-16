import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('Document Centre server-side search', () => {
  it('finds documents through their folder names without loading the entire library', () => {
    const searchHandler = source.slice(
      source.indexOf('export const getFirmDocumentPage'),
      source.indexOf('export const getFirmDocumentFolders'),
    );

    expect(searchHandler).toContain("searchRpc('search_firm_documents'");
    expect(searchHandler).toContain('_search: data.search?.trim() ?? \'\'');
    expect(searchHandler).toContain('_before_created_at: data.before?.createdAt ?? null');
    expect(searchHandler).toContain('_before_id: data.before?.id ?? null');
    expect(searchHandler).toContain('_limit: data.limit');
    expect(searchHandler).toContain('nextCursor: payload.nextCursor ?? null');
  });
});
