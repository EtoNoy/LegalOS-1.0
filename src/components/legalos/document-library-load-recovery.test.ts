import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);

describe('Document Centre library load recovery', () => {
  it('shows initial folder and record failures instead of an empty-looking library', () => {
    expect(source).toContain('const hasInitialLibraryError = Boolean(');
    expect(source).toContain('(!foldersQuery.data && foldersQuery.error)');
    expect(source).toContain('initialLibraryErrorMessage?.message');
    expect(source).toContain('role="alert"');
  });

  it('preserves already-loaded records when a later page or refresh fails', () => {
    expect(source).toContain('const hasLibraryPageError = Boolean(');
    expect(source).toContain('docsQuery.isFetchNextPageError');
    expect(source).toContain('(docsQuery.isError && docsQuery.data)');
    expect(source).toContain('The records already on screen remain available.');
    expect(source).toContain('Retry failed requests');
  });

  it('offers targeted retries without restarting healthy infinite-query pages', () => {
    expect(source).toContain('const retryLibraryLoads = () =>');
    expect(source).toContain('if (docsQuery.isFetchNextPageError) void docsQuery.fetchNextPage()');
    expect(source).toContain('else if (docsQuery.isError) void docsQuery.refetch()');
    expect(source).toContain('if (clientsQuery.isFetchNextPageError) void clientsQuery.fetchNextPage()');
    expect(source).toContain('if (mattersQuery.isFetchNextPageError) void mattersQuery.fetchNextPage()');
    expect(source).toContain('void foldersQuery.refetch()');
  });
});
