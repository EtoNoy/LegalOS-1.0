import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/lib/legalos/crm.functions.ts'), 'utf8');
const ui = readFileSync(resolve(process.cwd(), 'src/components/legalos/client-profile.tsx'), 'utf8');
const start = source.indexOf('export const getClientActivityPage');
const end = source.indexOf('export const getClientProfile', start);
const handler = source.slice(start, end);
const pageInput = source.slice(source.indexOf('const clientActivityPageInput'), start);

describe('Client activity history pagination', () => {
  it('requires an authenticated active firm member and verifies the client belongs to that firm', () => {
    expect(handler).toContain('.middleware([attachFirmSession, requireSupabaseAuth])');
    expect(handler).toContain('await requireActiveFirm(context, data.firmId)');
    expect(handler).toContain(".eq('id', data.clientId).eq('firm_id', data.firmId)");
    expect(handler).toContain('Client not found or you do not have permission to view it.');
  });

  it('bounds page sizes and uses stable newest-first pagination with an exact total', () => {
    expect(pageInput).toContain('offset: z.number().int().min(0).max(10000000).default(0)');
    expect(pageInput).toContain('limit: z.number().int().min(1).max(100).default(100)');
    expect(handler).toContain("{ count: 'exact' }");
    expect(handler).toContain(".order('occurred_at', { ascending: false }).order('id', { ascending: false })");
    expect(handler).toContain('.range(data.offset, data.offset + data.limit - 1)');
    expect(handler).toContain('total: result.count ?? 0');
    expect(source).toContain('communicationCount: communicationsResult.count ?? 0');
  });

  it('loads older activity on demand instead of silently stopping at the profile preview limit', () => {
    expect(ui).toContain("['crm', firmId, 'client-activity', clientId, activityLookup, activityFilter]");
    expect(ui).toContain("limit: 100");
    expect(ui).toContain('Load older activity');
    expect(ui).toContain('{activityRecords.length} of {activityTotal} activities loaded');
  });
});

it('checks the matter against the selected client and scopes the count and records before paging', () => {
  expect(pageInput).toContain('matterId: z.uuid().optional()');
  expect(handler).toContain(".eq('firm_id', data.firmId).eq('client_id', data.clientId).eq('id', data.matterId).maybeSingle()");
  expect(handler).toContain("if (data.matterId) records.eq('matter_id', data.matterId)");
  expect(handler.indexOf("records.eq('matter_id'")).toBeLessThan(handler.indexOf('.range('));
});

it('applies activity search and channel filtering to the entire accessible register before pagination', () => {
  expect(handler).toContain("records.eq('channel', data.channel)");
  expect(handler).toContain("crmRegisterSearchFilter(['subject', 'body', 'channel', 'direction'], data.search)");
  expect(handler.indexOf('records.or(filter)')).toBeLessThan(handler.indexOf('.range('));
  expect(ui).toContain('search: activityLookup, channel: activityFilter');
});
