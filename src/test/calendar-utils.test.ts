import { describe, expect, it } from 'vitest';
import { calendarDateKey, getCalendarDateRange, getCalendarMonthGrid, getCalendarWeekDates, shiftCalendarDate } from '@/lib/legalos/calendar-utils';

describe('calendar date helpers', () => {
  it('uses local calendar dates without shifting across time zones', () => {
    expect(calendarDateKey(new Date(2026, 11, 13, 23, 30))).toBe('2026-12-13');
  });

  it('builds Monday-to-Sunday week ranges', () => {
    const dates = getCalendarWeekDates(new Date(2026, 11, 13));
    expect(dates).toHaveLength(7);
    expect(dates.map(calendarDateKey)).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
    ]);
  });

  it('supports a Sunday-first calendar week and month grid', () => {
    expect(getCalendarWeekDates(new Date(2026, 11, 13), 'sunday').map(calendarDateKey)).toEqual([
      '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19',
    ]);
    expect(calendarDateKey(getCalendarMonthGrid(new Date(2026, 11, 13), 'sunday')[0]!)).toBe('2026-11-29');
    expect(calendarDateKey(getCalendarDateRange(new Date(2026, 11, 13), 'week', 'sunday').start)).toBe('2026-12-13');
  });

  it('builds a 42-day month grid that includes every day in the selected month', () => {
    const dates = getCalendarMonthGrid(new Date(2026, 11, 13));
    expect(dates).toHaveLength(42);
    expect(dates.some(date => calendarDateKey(date) === '2026-12-01')).toBe(true);
    expect(dates.some(date => calendarDateKey(date) === '2026-12-31')).toBe(true);
  });

  it('clamps month navigation to the last valid day of shorter months', () => {
    expect(calendarDateKey(shiftCalendarDate(new Date(2026, 0, 31), 'month', 1))).toBe('2026-02-28');
    expect(calendarDateKey(shiftCalendarDate(new Date(2028, 0, 31), 'month', 1))).toBe('2028-02-29');
    expect(calendarDateKey(shiftCalendarDate(new Date(2026, 2, 31), 'month', -1))).toBe('2026-02-28');
  });

  it('returns correct day, week and month agenda ranges', () => {
    const date = new Date(2026, 11, 13);
    expect(calendarDateKey(getCalendarDateRange(date, 'day').start)).toBe('2026-12-13');
    expect(calendarDateKey(getCalendarDateRange(date, 'week').start)).toBe('2026-12-07');
    expect(calendarDateKey(getCalendarDateRange(date, 'month').start)).toBe('2026-12-01');
    expect(calendarDateKey(getCalendarDateRange(date, 'month').end)).toBe('2027-01-01');
  });
});
