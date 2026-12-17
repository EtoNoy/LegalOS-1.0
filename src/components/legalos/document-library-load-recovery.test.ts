import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);

describe('Document Centre library load recovery', () => {
  it('does not hide folder-loading failures behind an apparently empty library', () => {
    expect(source).toContain('docsQuery.error || clientsQuery.error || mattersQuery.error || foldersQuery.error');
    expect(source).toContain('foldersQuery.error)?.message');
    expect(source).toContain('role="alert"');
  });

  it('offers a targeted retry for every failed library query', () => {
    expect(source).toContain('const retryLibraryLoads = () =>');
    expect(source).toContain('docsQuery.fetchNextPage() : docsQuery.refetch()');
    expect(source).toContain('clientsQuery.fetchNextPage() : clientsQuery.refetch()');
    expect(source).toContain('mattersQuery.fetchNextPage() : mattersQuery.refetch()');
    expect(source).toContain('void foldersQuery.refetch()');
    expect(source).toContain('Retry failed requests');
  });
});
