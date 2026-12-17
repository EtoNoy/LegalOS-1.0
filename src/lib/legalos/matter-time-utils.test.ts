import { describe, expect, it } from 'vitest';
import { filterMatterTimeEntries, summarizeMatterTimeEntries } from '@/lib/legalos/matter-time-utils';

const entries = [
  { id: '1', description: 'Prepared advice', duration_minutes: 90, work_date: '2026-12-10', billable: true, created_at: '2026-12-10T10:00:00Z' },
  { id: '2', description: 'Internal file review', duration_minutes: 30, work_date: '2026-12-11', billable: false, created_at: '2026-12-11T09:00:00Z' },
  { id: '3', description: 'Client conference', duration_minutes: 45, work_date: '2026-12-12', billable: true, created_at: '2026-12-12T09:00:00Z' },
];

describe('matter time management', () => {
  it('filters entries by description, billing type and inclusive work-date range', () => {
    expect(filterMatterTimeEntries(entries, { search: 'client', billing: 'billable' }).map(entry => entry.id)).toEqual(['3']);
    expect(filterMatterTimeEntries(entries, { billing: 'non_billable' }).map(entry => entry.id)).toEqual(['2']);
    expect(filterMatterTimeEntries(entries, { from: '2026-12-11', to: '2026-12-12' }).map(entry => entry.id)).toEqual(['3', '2']);
  });

  it('sorts newest work dates first and uses creation time as a tie-breaker', () => {
    expect(filterMatterTimeEntries(entries).map(entry => entry.id)).toEqual(['3', '2', '1']);
  });

  it('summarises total, billable and non-billable minutes without losing entry counts', () => {
    expect(summarizeMatterTimeEntries(entries)).toEqual({
      totalMinutes: 165, billableMinutes: 135, nonBillableMinutes: 30, entryCount: 3,
    });
  });

  it('returns an empty summary for an empty selection', () => {
    expect(summarizeMatterTimeEntries([])).toEqual({
      totalMinutes: 0, billableMinutes: 0, nonBillableMinutes: 0, entryCount: 0,
    });
  });
});
