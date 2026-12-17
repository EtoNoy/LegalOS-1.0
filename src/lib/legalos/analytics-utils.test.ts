import { describe, expect, it } from 'vitest';
import { formatAnalyticsCurrency, formatAnalyticsCurrencyTotals, formatAnalyticsDuration, getAnalyticsDateRange } from '@/lib/legalos/analytics-utils';

describe('live analytics helpers', () => {
  const now = new Date(2026, 11, 17, 17, 30);

  it('builds inclusive local-date reporting windows', () => {
    expect(getAnalyticsDateRange('30 days', now)).toEqual({ from: '2026-11-18', to: '2026-12-17' });
    expect(getAnalyticsDateRange('90 days', now)).toEqual({ from: '2026-09-19', to: '2026-12-17' });
    expect(getAnalyticsDateRange('6 months', now)).toEqual({ from: '2026-07-01', to: '2026-12-17' });
    expect(getAnalyticsDateRange('12 months', now)).toEqual({ from: '2026-01-01', to: '2026-12-17' });
    expect(getAnalyticsDateRange('This year', now)).toEqual({ from: '2026-01-01', to: '2026-12-17' });
  });

  it('keeps monetary totals separated by currency', () => {
    expect(formatAnalyticsCurrencyTotals([
      { currency: 'AUD', amountCents: 125000 },
      { currency: 'USD', amountCents: 50000 },
    ])).toContain('$1,250.00');
    expect(formatAnalyticsCurrencyTotals([
      { currency: 'AUD', amountCents: 125000 },
      { currency: 'USD', amountCents: 50000 },
    ])).toContain('USD');
    expect(formatAnalyticsCurrencyTotals([])).toBe('—');
    expect(formatAnalyticsCurrency(12345, 'INVALID')).toContain('INVALID');
  });

  it('formats durations as hours and minutes', () => {
    expect(formatAnalyticsDuration(0)).toBe('0h 0m');
    expect(formatAnalyticsDuration(125)).toBe('2h 5m');
    expect(formatAnalyticsDuration(-10)).toBe('0h 0m');
  });
});
