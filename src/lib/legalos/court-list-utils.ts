import { Temporal } from '@js-temporal/polyfill';
import { dateKeyAt, civilDayWindow } from './scheduling';

export type CourtListRange = 'this-week' | 'next-7' | 'next-14' | 'next-30';

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Local-time range [from, to). "This week" runs Monday to Sunday. */
export function courtListRange(id: CourtListRange, now: Date = new Date(), zone?: string) {
  if (zone) {
    const today = Temporal.PlainDate.from(dateKeyAt(now, zone));
    const first = id === 'this-week' ? today.subtract({ days: today.dayOfWeek - 1 }) : today;
    const days = id === 'next-30' ? 30 : id === 'next-14' ? 14 : 7;
    return {
      from: new Date(first.toZonedDateTime(zone).epochMilliseconds),
      to: new Date(first.add({ days }).toZonedDateTime(zone).epochMilliseconds),
    };
  }
  const today = startOfDay(now);
  if (id === 'this-week') {
    const sinceMonday = (today.getDay() + 6) % 7;
    const monday = addDays(today, -sinceMonday);
    return { from: monday, to: addDays(monday, 7) };
  }
  const days = id === 'next-7' ? 7 : id === 'next-14' ? 14 : 30;
  return { from: today, to: addDays(today, days) };
}

/** Group events by local calendar day, days and events in time order. */
export function groupEventsByDay<T extends { starts_at: string }>(events: T[], zone?: string) {
  const groups = new Map<string, { key: string; date: Date; events: T[] }>();
  for (const event of [...events].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())) {
    const start = new Date(event.starts_at);
    if (Number.isNaN(start.getTime())) continue;
    const key = zone ? dateKeyAt(start, zone) : dayKey(start);
    const group = groups.get(key) ?? { key, date: zone ? civilDayWindow(start, zone).todayStart : startOfDay(start), events: [] };
    group.events.push(event);
    groups.set(key, group);
  }
  return [...groups.values()];
}
