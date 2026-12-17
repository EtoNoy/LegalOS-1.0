import { describe, expect, it } from 'vitest';
import { calculateClientInvoiceBalances, groupPaymentsByInvoiceCurrency } from '@/lib/legalos/billing-utils';

describe('currency-safe billing totals', () => {
  it('groups payments by invoice currency and excludes payments whose invoice is not loaded', () => {
    const result = groupPaymentsByInvoiceCurrency([
      { invoice_id: 'aud-1', amount_cents: 12500 },
      { invoice_id: 'usd-1', amount_cents: 5000 },
      { invoice_id: 'aud-2', amount_cents: 2500 },
      { invoice_id: 'not-loaded', amount_cents: 9900 },
    ], [
      { id: 'aud-1', currency: 'AUD' },
      { id: 'usd-1', currency: 'usd' },
      { id: 'aud-2', currency: 'AUD' },
    ]);

    expect(result).toEqual({
      totals: [
        { currency: 'AUD', amountCents: 15000 },
        { currency: 'USD', amountCents: 5000 },
      ],
      unknownCurrencyPayments: 1,
    });
  });

  it('calculates client outstanding and overdue balances separately for every currency', () => {
    const result = calculateClientInvoiceBalances([
      { id: 'aud-open', amount_cents: 10000, currency: 'AUD', status: 'sent', due_on: '2026-12-10' },
      { id: 'usd-open', amount_cents: 8000, currency: 'USD', status: 'partially_paid', due_on: '2026-12-20' },
      { id: 'aud-draft', amount_cents: 5000, currency: 'AUD', status: 'draft', due_on: '2026-12-01' },
      { id: 'usd-paid', amount_cents: 3000, currency: 'USD', status: 'paid', due_on: '2026-12-01' },
    ], [
      { invoice_id: 'aud-open', amount_cents: 2500 },
      { invoice_id: 'usd-open', amount_cents: 2000 },
      { invoice_id: 'usd-paid', amount_cents: 3000 },
    ], '2026-12-17');

    expect(result.outstanding).toEqual([
      { currency: 'AUD', amountCents: 7500 },
      { currency: 'USD', amountCents: 6000 },
    ]);
    expect(result.overdue).toEqual([
      { currency: 'AUD', amountCents: 7500 },
      { currency: 'USD', amountCents: 0 },
    ]);
  });

  it('does not report negative balances after overpayments', () => {
    const result = calculateClientInvoiceBalances([
      { id: 'overpaid', amount_cents: 1000, currency: 'AUD', status: 'sent', due_on: '2026-12-01' },
    ], [{ invoice_id: 'overpaid', amount_cents: 1200 }], '2026-12-17');

    expect(result.outstanding).toEqual([{ currency: 'AUD', amountCents: 0 }]);
    expect(result.overdue).toEqual([{ currency: 'AUD', amountCents: 0 }]);
  });
});
