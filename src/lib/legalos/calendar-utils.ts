export type CalendarView = 'day' | 'week' | 'month' | 'agenda';

export function calendarDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getCalendarWeekDates(date: Date, weekStart: 'monday' | 'sunday' = 'monday'): Date[] {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const firstDay = weekStart === 'sunday' ? 0 : 1;
  start.setDate(start.getDate() - ((start.getDay() - firstDay + 7) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
}

export function getCalendarMonthGrid(date: Date, weekStart: 'monday' | 'sunday' = 'monday'): Date[] {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const start = new Date(first);
  const firstDay = weekStart === 'sunday' ? 0 : 1;
  start.setDate(start.getDate() - ((start.getDay() - firstDay + 7) % 7));
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return day;
  });
}

export function getCalendarDateRange(date: Date, view: CalendarView, weekStart: 'monday' | 'sunday' = 'monday'): { start: Date; end: Date } {
  if (view === 'day') {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start, end };
  }
  if (view === 'week') {
    const dates = getCalendarWeekDates(date, weekStart);
    const start = dates[0] ?? new Date(date);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { start, end };
  }
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  return { start, end };
}

export function shiftCalendarDate(date: Date, view: CalendarView, direction: -1 | 1): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (view === 'month' || view === 'agenda') {
    const originalDay = next.getDate();
    next.setDate(1);
    next.setMonth(next.getMonth() + direction);
    const finalDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(originalDay, finalDay));
  } else if (view === 'day') {
    next.setDate(next.getDate() + direction);
  } else {
    next.setDate(next.getDate() + direction * 7);
  }
  return next;
}
