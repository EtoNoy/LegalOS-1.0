import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(process.cwd(), 'src/lib/legalos/crm.functions.ts'), 'utf8');

describe('Conflict search completeness', () => {
  it('counts every searchable category and refuses to present capped results as complete', () => {
    const start = source.indexOf('export const runConflictSearch');
    const end = source.indexOf('export const findContactMatches', start);
    const handler = source.slice(start, end);
    expect((handler.match(/count: 'exact'/g) ?? []).length).toBe(7);
    expect((handler.match(/\.range\(0, 99\)/g) ?? []).length).toBe(7);
    expect(handler).toContain("capped.push('matter parties')");
    expect(handler).toContain("capped.push('client contacts')");
    expect(handler).toContain("from('crm_client_contacts')");
    expect(handler).toContain("buildSearchOrFilter(['name', 'notes', 'email', 'phone'], data.term)");
    expect(handler).toContain("select('id,matter_id,name,role,notes,email,phone'");
    expect(handler).toContain('if (!isMissingColumn(current.error)) return current');
    expect(handler).toContain("buildSearchOrFilter(['name', 'notes'], data.term)");
    expect(handler).toContain('partyContactSearchAvailable = false');
    expect(handler).toContain("if ((parties.count ?? 0) > 100) capped.push('matter parties')");
    expect(handler).toContain('No partial result has been treated as complete');
  });

  it('keeps firm scope and private response caching on conflict searches', () => {
    const start = source.indexOf('export const runConflictSearch');
    const end = source.indexOf('export const findContactMatches', start);
    const handler = source.slice(start, end);
    expect(handler).toContain("setResponseHeader('Cache-Control', 'private, no-store')");
    expect(handler).toContain('await requireActiveFirm(context, data.firmId)');
    expect(handler).toContain(".eq('firm_id', data.firmId)");
  });
});
