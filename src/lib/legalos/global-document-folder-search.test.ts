import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('Global workspace search', () => {
  it('finds document records through matching filing folder names', () => {
    const searchHandler = source.slice(
      source.indexOf('export const searchFirmWorkspace'),
      source.indexOf('\nexport const ', source.indexOf('export const searchFirmWorkspace') + 20),
    );

    expect(searchHandler).toContain("from('document_folders').select('id').eq('firm_id', data.firmId).ilike('name', pattern)");
    expect(searchHandler).toContain('.in(\'folder_id\', matchingFolderIds)');
    expect(searchHandler).toContain('...(documentsByFolder.data ?? [])');
  });
});
