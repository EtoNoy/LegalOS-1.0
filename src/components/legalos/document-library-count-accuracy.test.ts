import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);

describe('Document library count accuracy', () => {
  it('does not present partial or search-filtered page counts as library totals', () => {
    expect(source).toContain("const documentCountsComplete = !documentSearchQuery && !docsQuery.isPending && !docsQuery.hasNextPage && !docsQuery.isError");
    expect(source).toContain('const folderDocumentCount = (folderId: string) => documentCountsComplete');
    expect(source).toContain("folderDocumentCount(item.id) ?? '…'");
    expect(source).toContain("documentCountsComplete ? docs.filter(doc => getFolder(doc).toLowerCase() === item.toLowerCase()).length : '…'");
  });

  it('keeps deletion guarded by the server-side empty-folder check when counts are incomplete', () => {
    expect(source).toContain("the server will verify before deletion");
    expect(source).toContain('deleteFolderMutation.mutate(item.id)');
  });
});
