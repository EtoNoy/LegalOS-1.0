import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('Document folder pagination', () => {
  it('loads folder trees in deterministic pages instead of relying on one capped query', () => {
    const handler = source.slice(
      source.indexOf('export const getFirmDocumentFolders'),
      source.indexOf('export const createFirmDocumentFolder'),
    );
    expect(handler).toContain('const pageSize = 1000');
    expect(handler).toContain('const maximumFolders = 20000');
    expect(handler).toContain('.order(\'name\', { ascending: true }).order(\'id\', { ascending: true })');
    expect(handler).toContain('.range(offset, offset + pageSize - 1)');
    expect(handler).toContain('folders.push(...page)');
    expect(handler).toContain('more than 20,000 document folders');
  });

  it('allows document search to match more than the first hundred related records', () => {
    const handler = source.slice(
      source.indexOf('export const getFirmDocumentPage'),
      source.indexOf('export const getFirmDocumentFolders'),
    );
    expect(handler).toContain("searchRpc('search_firm_documents'");
    expect(handler).not.toContain('.limit(1000)');
    expect(handler).toContain('_search: data.search?.trim() ?? \'\'');
  });
});
