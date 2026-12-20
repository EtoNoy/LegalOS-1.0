import { isWithinLocalDateRange } from './crm-utils';
import { describe, expect, it } from 'vitest';
import { dateKeyAt, deadlineInstant, scheduleZone, wallInput } from './scheduling';
import { getTaskCountWindow, getTaskCounts, matchesTaskFilters } from './task-utils';
import { getTaskTemplateDueDate } from './task-templates';
import { formatEventWhen } from './event-utils';

const zone = 'Australia/Sydney';
describe('account scheduling', () => {
  it('validates stored preferences and supports half-hour offsets', () => {
    for (const value of [null, 'invalid', '', '+10:00', {}]) expect(scheduleZone(value)).toBe(zone);
    expect(scheduleZone('UTC')).toBe('UTC');
    expect(deadlineInstant('2026-06-01T09:00', 'Australia/Adelaide')).toBe('2026-05-31T23:30:00.000Z');
    expect(wallInput('2026-05-31T23:30:00Z', 'Australia/Adelaide')).toBe('2026-06-01T09:00');
    expect(deadlineInstant('', zone, '2026-01-01T00:00:00Z')).toBe('');
  });
  it('rejects invalid, offset-bearing, skipped and duplicated local times', () => {
    for (const value of ['2026-02-29T10:00', '2026-04-01T10:00Z', '2026-04-01']) {
      expect(() => deadlineInstant(value, zone)).toThrow('valid date');
    }
    for (const value of ['2026-10-04T02:30', '2026-04-05T02:30']) {
      expect(() => deadlineInstant(value, zone)).toThrow('Australia/Sydney');
    }
  });
  it('preserves either occurrence and fractional precision on unrelated edits', () => {
    for (const instant of ['2026-04-04T15:30:27.123456+00:00', '2026-04-04T16:30:12Z']) {
      expect(wallInput(instant, zone)).toBe('2026-04-05T02:30');
      expect(deadlineInstant('2026-04-05T02:30', zone, instant)).toBe(instant);
    }
  });
  it.each([['2026-10-04', 23], ['2026-04-05', 25]] as const)('aligns list, filter and query on %s', (day, hours) => {
    const now = Date.parse(day + 'T00:00:00Z');
    const bounds = getTaskCountWindow(new Date(now), zone);
    const start = Date.parse(bounds.todayStart);
    const end = Date.parse(bounds.tomorrowStart);
    expect(end - start).toBe(hours * 3600000);
    expect(Date.parse(bounds.next7End) - now).toBe(168 * 3600000);
    const rows = [start - 1, start, end - 1, end].map((t, i) => ({
      id: String(i), title: 'File', due_at: new Date(t).toISOString(),
      completed: false, assignee_id: null, created_at: bounds.now,
    }));
    expect(getTaskCounts(rows, now, bounds).dueToday).toBe(1);
    expect(rows.map(row => matchesTaskFilters(row, {
      status: 'open', assignment: 'everyone', search: '', due: 'today',
    }, null, now, bounds))).toEqual([false, false, true, false]);
    expect(rows.map(row => matchesTaskFilters(row, {
      status: 'open', assignment: 'everyone', search: '', due: 'next7',
    }, null, now, bounds))).toEqual([false, false, false, true]);
  });
  it('keeps calendar, checklist and relative event labels on the chosen day', () => {
    const time = '2026-10-04T13:30:00Z';
    const now = new Date('2026-10-04T12:00:00Z');
    expect(dateKeyAt(time, zone)).toBe('2026-10-05');
    expect(isWithinLocalDateRange(time, "2026-10-05", "2026-10-05", zone)).toBe(true);
    expect(isWithinLocalDateRange(time, "2026-10-05", undefined, "Australia/Perth")).toBe(false);
    expect(dateKeyAt(time, 'Australia/Perth')).toBe('2026-10-04');
    expect(formatEventWhen(time, now, zone)).toMatch(/^Tomorrow/);
    expect(formatEventWhen(time, now, 'Australia/Perth')).toMatch(/^Today/);
    expect(getTaskTemplateDueDate('2026-10-03', 1, zone)).toBe('2026-10-04T12:59:00.000Z');
  });
});
