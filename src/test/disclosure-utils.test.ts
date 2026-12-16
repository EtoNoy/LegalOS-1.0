import { describe, expect, it } from 'vitest';
import { getDisclosureSummary, isDisclosureOverdue, isDisclosureOutstanding, localDateKey } from '@/lib/legalos/disclosure-utils';

describe('disclosure register calculations', () => {
  it('counts only requested and partially received items as outstanding', () => {
    expect(isDisclosureOutstanding('requested')).toBe(true);
    expect(isDisclosureOutstanding('part_received')).toBe(true);
    expect(isDisclosureOutstanding('received')).toBe(false);
    expect(isDisclosureOutstanding('not_available')).toBe(false);
    expect(isDisclosureOutstanding('not_required')).toBe(false);
  });

  it('marks a due item overdue only while it remains outstanding', () => {
    expect(isDisclosureOverdue({ status: 'requested', due_on: '2026-12-15' }, '2026-12-16')).toBe(true);
    expect(isDisclosureOverdue({ status: 'part_received', due_on: '2026-12-16' }, '2026-12-16')).toBe(false);
    expect(isDisclosureOverdue({ status: 'received', due_on: '2026-12-10' }, '2026-12-16')).toBe(false);
    expect(isDisclosureOverdue({ status: 'requested', due_on: null }, '2026-12-16')).toBe(false);
  });

  it('summarises a mixed disclosure register without treating closed items as outstanding', () => {
    const items = [
      { status: 'requested' as const, due_on: '2026-12-15' },
      { status: 'part_received' as const, due_on: '2026-12-20' },
      { status: 'received' as const, due_on: '2026-12-10' },
      { status: 'not_available' as const, due_on: null },
    ];
    expect(getDisclosureSummary(items, '2026-12-16')).toEqual({ total: 4, outstanding: 2, received: 1, overdue: 1 });
  });

  it('formats a date key using local calendar time', () => {
    expect(localDateKey(new Date(2026, 11, 16, 0, 5))).toBe('2026-12-16');
  });
});
