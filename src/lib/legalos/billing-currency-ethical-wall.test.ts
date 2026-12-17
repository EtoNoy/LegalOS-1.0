import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261217113522_respect_ethical_walls_currency_billing.sql'), 'utf8');

describe('Currency-aware billing ethical-wall isolation', () => {
  it('filters invoices by matter access before calculating payment totals or balances', () => {
    expect(migration).toContain('with visible_invoices as');
    expect(migration).toContain('(i.matter_id is null or public.can_access_matter(i.matter_id))');
    expect(migration).toContain('join visible_invoices i on i.id = p.invoice_id');
    expect(migration).toContain('from visible_invoices i');
  });

  it('retains owner/solicitor authorization and currency-separated aggregates', () => {
    expect(migration).toContain("public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[])");
    expect(migration).toContain('group by invoice_currency');
    expect(migration).toContain('order by invoice_currency');
    expect(migration).toContain('revoke all on function public.get_firm_billing_summary_by_currency(uuid) from public, anon');
    expect(migration).toContain('grant execute on function public.get_firm_billing_summary_by_currency(uuid) to authenticated');
  });
});
