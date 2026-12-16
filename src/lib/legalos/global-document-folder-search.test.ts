import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('Global workspace search', () => {
  it('uses the same ethical-wall-aware search for document metadata and related filing context', () => {
    const searchHandler = source.slice(
      source.indexOf('export const searchFirmWorkspace'),
      source.indexOf('\nexport const ', source.indexOf('export const searchFirmWorkspace') + 20),
    );

    expect(searchHandler).toContain("documentSearchRpc('search_firm_documents'");
    expect(searchHandler).toContain('_search: data.query');
    expect(searchHandler).toContain('_limit: 4');
    expect(searchHandler).not.toContain('_offset');
    expect(searchHandler).toContain('...uniqueById(matchingDocuments)');
    expect(searchHandler).not.toContain("from('document_folders')");
  });
});
