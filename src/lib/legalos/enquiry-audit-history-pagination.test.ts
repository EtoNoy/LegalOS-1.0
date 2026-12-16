import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/lib/legalos/crm.functions.ts'), 'utf8');
const ui = readFileSync(resolve(process.cwd(), 'src/components/legalos/crm-workspace.tsx'), 'utf8');

describe('Enquiry audit history pagination', () => {
  it('uses bounded deterministic pages with exact totals and private caching', () => {
    const start = source.indexOf('export const getEnquiryAuditHistory');
    const end = source.indexOf('const searchTermSchema', start);
    const handler = source.slice(start, end);
    expect(handler).toContain("setResponseHeader('Cache-Control', 'private, no-store')");
    expect(handler).toContain("select('id,actor_id,action,old_data,new_data,created_at', { count: 'exact' })");
    expect(handler).toContain(".order('created_at', { ascending: false })");
    expect(handler).toContain(".order('id', { ascending: false })");
    expect(handler).toContain('.range(data.offset, data.offset + data.limit - 1)');
    expect(handler).toContain('nextOffset: data.offset + records.length < total');
    expect(handler).toContain("z.number().int().min(1).max(100).default(50)");
  });

  it('retains loaded history and supports retrying or loading older pages', () => {
    expect(ui).toContain('useInfiniteQuery({');
    expect(ui).toContain('historyQuery.data?.pages.flatMap(page => page.records)');
    expect(ui).toContain('historyQuery.fetchNextPage()');
    expect(ui).toContain('historyQuery.refetch()');
    expect(ui).toContain('Load older history');
  });

  it('keeps the owner-only audit-history boundary', () => {
    expect(source).toContain("if (!permission.data) throw new Error('Only firm owners can view enquiry audit history.')");
  });
});
