import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const server = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
const ui = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');

describe('Document history pagination', () => {
  it('uses bounded, deterministic server-side pages and exact totals for versions', () => {
    const handler = server.slice(server.indexOf('export const getFirmDocumentVersions'), server.indexOf('export const createFirmDocumentVersion'));
    expect(handler).toContain("limit: z.number().int().min(1).max(100).default(50)");
    expect(handler).toContain("{ count: 'exact' }");
    expect(handler).toContain(".order('version_number', { ascending: false })");
    expect(handler).toContain('beforeVersionNumber');
    expect(handler).toContain('query.limit(data.limit + 1)');
    expect(handler).toContain('nextCursor');
    expect(handler).not.toContain('.range(');
    expect(handler).toContain('getNextDocumentOffset(data.offset, data.limit, total)');
    expect(handler).toContain("version.status === 'uploading' && version.uploaded_by === context.userId");
    expect(handler).toContain('version.storage_path : null');
    expect(handler).toContain("setResponseHeader('Cache-Control', 'private, no-store')");
  });

  it('uses bounded, stable server-side pages and exact totals for activity', () => {
    const handler = server.slice(server.indexOf('export const getFirmDocumentActivity'), server.indexOf('export const createFirmDocumentVersionPreviewUrl'));
    expect(handler).toContain("{ count: 'exact' }");
    expect(handler).toContain(".order('created_at', { ascending: false }).order('id', { ascending: false })");
    expect(handler).toContain(".order('created_at', { ascending: false }).order('id', { ascending: false })");
    expect(handler).toContain('created_at.lt.');
    expect(handler).toContain('id.lt.');
    expect(handler).toContain('query.limit(data.limit + 1)');
    expect(handler).toContain('nextCursor');
    expect(handler).not.toContain('.range(');
    expect(handler).toContain('getNextDocumentOffset(data.offset, data.limit, total)');
    expect(handler).toContain("setResponseHeader('Cache-Control', 'private, no-store')");
  });

  it('loads history incrementally and exposes explicit controls for older records', () => {
    expect(ui).toContain("queryKey: ['firm', firmId, 'document-versions', selectedDoc?.id]");
    expect(ui).toContain("queryKey: ['firm', firmId, 'document-activity', selectedDoc?.id]");
    expect(ui).toContain('documentVersionsQuery.fetchNextPage');
    expect(ui).toContain('documentActivityQuery.fetchNextPage');
    expect(ui).toContain('Load older versions');
    expect(ui).toContain('Load older activity');
    expect(ui).toContain('Retry loading older versions');
    expect(ui).toContain('Retry loading older activity');
    expect(ui).toContain('Your existing history is still available.');
    expect(ui).toContain('versions loaded');
    expect(ui).toContain('events loaded');
    expect(ui).toContain('documentVersionsQuery.data?.pages[0]?.total');
    expect(ui).toContain('beforeVersionNumber: pageParam ?? undefined');
    expect(ui).toContain('before: pageParam ?? undefined');
    expect(ui).toContain('documentActivityQuery.data?.pages[0]?.total');
  });
});
