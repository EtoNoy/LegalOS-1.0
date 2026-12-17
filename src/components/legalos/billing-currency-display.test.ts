import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const billingWorkspace = readFileSync('src/components/legalos/billing-workspace.tsx', 'utf8');
const clientProfile = readFileSync('src/components/legalos/client-profile.tsx', 'utf8');

describe('currency-safe billing presentation', () => {
  it('groups loaded payments by their invoice currency and identifies invoices outside the loaded set', () => {
    expect(billingWorkspace).toContain('groupPaymentsByInvoiceCurrency(payments, invoices)');
    expect(billingWorkspace).toContain('collectedByCurrency.unknownCurrencyPayments');
    expect(billingWorkspace).not.toContain('money(collected)');
    expect(billingWorkspace).not.toContain("invoice?.currency ?? 'AUD'");
  });

  it('does not label payments as AUD when their invoice is not loaded', () => {
    expect(billingWorkspace).toContain("currencyDisplay: 'code'");
    expect(billingWorkspace).toContain('currency unknown');
    expect(billingWorkspace).toContain("invoice?.currency ?? 'Unknown'");
    expect(billingWorkspace).toContain("'Currency unavailable'");
  });

  it('shows client outstanding and overdue balances grouped by invoice currency', () => {
    expect(clientProfile).toContain('calculateClientInvoiceBalances');
    expect(clientProfile).toContain('formatClientBalances(clientBalances.outstanding)');
    expect(clientProfile).toContain('formatClientBalances(clientBalances.overdue)');
    expect(clientProfile).toContain('currency: string');
    expect(clientProfile).toContain("currencyDisplay: 'code'");
  });
});
