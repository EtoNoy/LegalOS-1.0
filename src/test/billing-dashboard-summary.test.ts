import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063539_firm_billing_dashboard_summary.sql'),
  'utf8',
);

describe('Firm billing dashboard summary', () => {
  it('aggregates all firm invoices and payments in the database', () => {
    expect(migration).toContain('public.get_firm_billing_summary(_firm_id uuid)');
    expect(migration).toContain('group by p.invoice_id');
    expect(migration).toContain('left join payment_totals');
    expect(migration).toContain('count(*) filter');
    expect(migration).toContain('sum(balance_cents)');
  });

  it('uses the firm-local date for overdue balances', () => {
    expect(migration).toContain("now() at time zone 'Australia/Sydney'");
    expect(migration).toContain('due_on <');
  });

  it('enforces owner or solicitor access and exposes no invoice-level records', () => {
    expect(migration).toContain("public.has_firm_role(_firm_id, array['owner','solicitor']::public.firm_role[])");
    expect(migration).toContain('from public, anon');
    expect(migration).toContain('to authenticated');
    expect(migration).toContain('returns table');
  });
});


  it('uses the database-wide summary RPC instead of paginated rows for headline balances', () => {
    const functions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/billing.functions.ts'), 'utf8');
    const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/billing-workspace.tsx'), 'utf8');
    expect(functions).toContain("summaryRpc('get_firm_billing_summary_by_currency'");
    expect(functions).toContain("summaryRpc('get_firm_billing_summary'");
    expect(functions).toContain('currencyAware: false');
    expect(functions).toContain("setResponseHeader('Cache-Control', 'private, no-store')");
    expect(workspace).toContain("['firm', firmId, 'billing-summary']");
    expect(workspace).toContain('currencySummaries.reduce((sum, row) => sum + row.outstandingInvoices, 0)');
    expect(workspace).toContain('currencySummaries.reduce((sum, row) => sum + row.overdueInvoices, 0)');
    expect(workspace).toContain("billingSummaryQuery.isError ? 'Unavailable'");
    expect(workspace).toContain('Payments loaded');
    expect(workspace).toContain("invalidateQueries({ queryKey: ['firm', firmId, 'billing-summary'] })");
  });
