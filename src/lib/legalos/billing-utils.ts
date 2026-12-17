export type InvoiceCurrencyRecord = { id: string; currency: string | null | undefined };
export type PaymentCurrencyRecord = { invoice_id: string; amount_cents: number };

export type CurrencyAmount = { currency: string; amountCents: number };

function normalizeCurrency(value: string | null | undefined): string {
  return (value ?? '').trim().toUpperCase() || 'AUD';
}

/** Sum loaded payment records by their invoice currency; never assume a currency when the invoice is not loaded. */
export function groupPaymentsByInvoiceCurrency(
  payments: PaymentCurrencyRecord[],
  invoices: InvoiceCurrencyRecord[],
): { totals: CurrencyAmount[]; unknownCurrencyPayments: number } {
  const currencyByInvoiceId = new Map(invoices.map(invoice => [invoice.id, normalizeCurrency(invoice.currency)]));
  const totals = new Map<string, number>();
  let unknownCurrencyPayments = 0;

  for (const payment of payments) {
    const currency = currencyByInvoiceId.get(payment.invoice_id);
    const amount = Number(payment.amount_cents);
    if (!currency || !Number.isSafeInteger(amount) || amount < 0) {
      unknownCurrencyPayments += 1;
      continue;
    }
    totals.set(currency, (totals.get(currency) ?? 0) + amount);
  }

  return {
    totals: [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amountCents]) => ({ currency, amountCents })),
    unknownCurrencyPayments,
  };
}

export type ClientInvoiceBalanceRecord = {
  id: string;
  amount_cents: number;
  currency: string | null | undefined;
  status: string;
  due_on: string | null;
};
export type InvoicePaymentRecord = { invoice_id: string; amount_cents: number };

/** Calculate outstanding and overdue balances independently for each invoice currency. */
export function calculateClientInvoiceBalances(
  invoices: ClientInvoiceBalanceRecord[],
  payments: InvoicePaymentRecord[],
  today: string,
): { outstanding: CurrencyAmount[]; overdue: CurrencyAmount[] } {
  const paidByInvoice = new Map<string, number>();
  for (const payment of payments) {
    paidByInvoice.set(payment.invoice_id, (paidByInvoice.get(payment.invoice_id) ?? 0) + Number(payment.amount_cents || 0));
  }

  const currencies = [...new Set(invoices.map(invoice => normalizeCurrency(invoice.currency)))].sort();
  const outstanding = new Map(currencies.map(currency => [currency, 0]));
  const overdue = new Map(currencies.map(currency => [currency, 0]));

  for (const invoice of invoices) {
    if (['draft', 'paid', 'void'].includes(invoice.status)) continue;
    const currency = normalizeCurrency(invoice.currency);
    const balance = Math.max(0, Number(invoice.amount_cents) - (paidByInvoice.get(invoice.id) ?? 0));
    if (balance <= 0) continue;
    outstanding.set(currency, (outstanding.get(currency) ?? 0) + balance);
    if (invoice.due_on && invoice.due_on < today) overdue.set(currency, (overdue.get(currency) ?? 0) + balance);
  }

  return {
    outstanding: [...outstanding.entries()].map(([currency, amountCents]) => ({ currency, amountCents })),
    overdue: [...overdue.entries()].map(([currency, amountCents]) => ({ currency, amountCents })),
  };
}
