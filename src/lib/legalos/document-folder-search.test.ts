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

    expect(searchHandler).toContain("from('document_folders').select('id').eq('firm_id', data.firmId).or(folderFilter)");
    expect(searchHandler).toContain('folder_id.in.(');
    expect(searchHandler).toContain(".eq('firm_id', data.firmId)");
    expect(searchHandler).toContain(".range(data.offset, data.offset + data.limit - 1)");
  });
});
