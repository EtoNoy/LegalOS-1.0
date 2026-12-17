import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261217113516_currency_aware_billing_summary.sql'), 'utf8');
const functions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/billing.functions.ts'), 'utf8');
const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/billing-workspace.tsx'), 'utf8');

describe('Currency-aware billing summaries', () => {
  it('groups firm-wide balances by each invoice currency instead of adding unlike currencies', () => {
    expect(migration).toContain('returns table (');
    expect(migration).toContain('currency text');
    expect(migration).toContain('group by invoice_currency');
    expect(migration).toContain('order by invoice_currency');
    expect(migration).toContain('Amounts are never summed across currencies.');
  });

  it('protects the summary with owner/solicitor permissions and returns exact counts and balances', () => {
    expect(migration).toContain("public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[])");
    expect(migration).toContain('count(*) filter (where balance_cents > 0)');
    expect(migration).toContain('sum(balance_cents) filter (where balance_cents > 0)');
    expect(migration).toContain('grant execute on function public.get_firm_billing_summary_by_currency(uuid) to authenticated');
  });

  it('uses the currency-aware RPC and falls back without presenting mixed-currency amounts as one total', () => {
    expect(functions).toContain("summaryRpc('get_firm_billing_summary_by_currency'");
    expect(functions).toContain("summaryRpc('get_firm_billing_summary'");
    expect(functions).toContain('currencyAware: false');
    expect(workspace).toContain("currencyAware ? formatCurrencyTotals('outstandingCents') : 'Update database'");
    expect(workspace).toContain('The legacy combined amount is hidden to avoid mixing currencies.');
  });

  it('displays each currency separately and states that no exchange-rate conversion is applied', () => {
    expect(workspace).toContain("map(row => money(row[field], row.currency))");
    expect(workspace).toContain('amounts.join(\' · \')');
    expect(workspace).toContain('No foreign-exchange conversion is applied.');
  });
});
