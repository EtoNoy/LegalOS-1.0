export type AnalyticsCurrencyAmount = { currency: string; amountCents: number };
export type AnalyticsOutstandingCurrency = {
  currency: string;
  invoiceCount: number;
  amountCents: number;
  overdueInvoiceCount: number;
  overdueCents: number;
};
export type AnalyticsMonthlyPoint = {
  month: string;
  newClients: number;
  newMatters: number;
  newEnquiries: number;
  collectedByCurrency: AnalyticsCurrencyAmount[];
  billableMinutes: number;
  nonBillableMinutes: number;
};
export type AnalyticsResult = {
  period: { from: string; to: string };
  overview: {
    newClients: number;
    newMatters: number;
    enquiries: number;
    convertedEnquiries: number;
    conversionRate: number;
    activeMatters: number;
    closedMatters: number;
    openTasks: number;
    overdueTasks: number;
    completedTasks: number;
    billableMinutes: number;
    nonBillableMinutes: number;
    communications: number;
    collectedByCurrency: AnalyticsCurrencyAmount[];
    outstandingByCurrency: AnalyticsOutstandingCurrency[];
    communicationsByChannel: Array<{ channel: string; count: number }>;
  };
  monthly: AnalyticsMonthlyPoint[];
  practiceAreas: Array<{ name: string; count: number }>;
  pipeline: Array<{ name: string; stageType: string; count: number }>;
};

export type AnalyticsPeriod = '30 days' | '90 days' | '6 months' | '12 months' | 'This year';

export function getAnalyticsDateRange(period: AnalyticsPeriod, now = new Date()): { from: string; to: string } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  if (period === '30 days') start.setDate(start.getDate() - 29);
  else if (period === '90 days') start.setDate(start.getDate() - 89);
  else if (period === '6 months') {
    start.setDate(1);
    start.setMonth(start.getMonth() - 5);
  } else if (period === '12 months') {
    start.setDate(1);
    start.setMonth(start.getMonth() - 11);
  } else {
    start.setMonth(0, 1);
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  const key = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return { from: key(start), to: key(end) };
}

export function formatAnalyticsCurrency(amountCents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-AU', { style: 'currency', currency, currencyDisplay: 'code' }).format(amountCents / 100);
  } catch {
    return `${currency} ${(amountCents / 100).toFixed(2)}`;
  }
}

export function formatAnalyticsCurrencyTotals(rows: AnalyticsCurrencyAmount[]): string {
  return rows.length ? rows.map(row => formatAnalyticsCurrency(row.amountCents, row.currency)).join(' · ') : '—';
}

export function formatAnalyticsDuration(minutes: number): string {
  const safeMinutes = Math.max(0, Math.floor(minutes || 0));
  return `${Math.floor(safeMinutes / 60)}h ${safeMinutes % 60}m`;
}
