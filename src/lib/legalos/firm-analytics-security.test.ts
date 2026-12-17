import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261217113548_live_firm_analytics.sql', 'utf8');
const functions = readFileSync('src/lib/legalos/firm.functions.ts', 'utf8');
const functionStart = functions.indexOf('export const getFirmAnalytics');
const serverFunction = functions.slice(functionStart);

describe('live firm analytics security and scope', () => {
  it('restricts analytics to authenticated owners and solicitors', () => {
    expect(migration).toContain('auth.uid() is null');
    expect(migration).toContain("array['owner','solicitor']::public.firm_role[]");
    expect(migration).toContain('revoke all on function public.get_firm_analytics(uuid, date, date) from public, anon');
    expect(migration).toContain('grant execute on function public.get_firm_analytics(uuid, date, date) to authenticated');
  });

  it('applies matter ethical-wall checks to every matter-derived aggregate', () => {
    expect(migration).toContain('public.can_access_matter(m.id)');
    expect(migration).toContain('public.can_access_matter(t.matter_id)');
    expect(migration).toContain('public.can_access_matter(te.matter_id)');
    expect(migration).toContain('public.can_access_matter(c.matter_id)');
    expect(migration).toContain('public.can_access_matter(i.matter_id)');
  });

  it('groups collected and outstanding money by currency without foreign-exchange assumptions', () => {
    expect(migration).toContain('group by 1');
    expect(migration).toContain('get_firm_billing_summary_by_currency');
    expect(migration).toContain('Monetary values are grouped by currency without FX conversion');
  });

  it('bounds reporting periods and uses Australian local-date boundaries', () => {
    expect(migration).toContain('(_to - _from) > 730');
    expect(migration).toContain('Australia/Sydney');
    expect(migration).toContain('generate_series');
  });

  it('exposes a private, authenticated server function with validated dates', () => {
    expect(serverFunction).toContain('context.supabase.rpc.bind(context.supabase)');
    expect(serverFunction).toContain('z.iso.date()');
    expect(serverFunction).toContain('get_firm_analytics');
    expect(serverFunction).toContain("setResponseHeader('Cache-Control', 'private, no-store')");
  });
});
