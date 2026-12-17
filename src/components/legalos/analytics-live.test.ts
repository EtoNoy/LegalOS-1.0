import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync('src/components/legalos/departments.tsx', 'utf8');
const start = source.indexOf('export function AnalyticsPage()');
const end = source.indexOf('export function ReputationPage()', start);
const analyticsPage = source.slice(start, end);

describe('live Analytics page', () => {
  it('loads real firm analytics for a selectable local-date reporting period', () => {
    expect(analyticsPage).toContain('getFirmAnalytics');
    expect(analyticsPage).toContain('getAnalyticsDateRange(period)');
    expect(analyticsPage).toContain('30 days');
    expect(analyticsPage).toContain('12 months');
    expect(analyticsPage).toContain('This year');
  });

  it('displays live operational and financial metrics without synthetic sample values', () => {
    expect(analyticsPage).toContain('overview.enquiries');
    expect(analyticsPage).toContain('overview.newClients');
    expect(analyticsPage).toContain('overview.activeMatters');
    expect(analyticsPage).toContain('overview.conversionRate');
    expect(analyticsPage).toContain('overview.openTasks');
    expect(analyticsPage).not.toContain('$48,620');
    expect(analyticsPage).not.toContain('sample performance');
  });

  it('keeps revenue and outstanding balances grouped by currency', () => {
    expect(analyticsPage).toContain('formatAnalyticsCurrencyTotals(overview.collectedByCurrency)');
    expect(analyticsPage).toContain('formatAnalyticsCurrencyTotals(outstanding)');
    expect(analyticsPage).toContain('no foreign-exchange conversion is applied');
  });

  it('does not claim that billable time has been invoiced or paid', () => {
    expect(analyticsPage).toContain('billable time is not necessarily invoiced or paid');
  });
});
