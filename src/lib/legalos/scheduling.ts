import { Temporal } from '@js-temporal/polyfill';

export const DEFAULT_ZONE = 'Australia/Sydney';

export function scheduleZone(candidate: unknown): string {
  if (typeof candidate !== 'string' || !candidate || /^[+-]/.test(candidate)) return DEFAULT_ZONE;
  try {
    new Intl.DateTimeFormat('en-AU', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_ZONE;
  }
}

function zoned(value: Date | string | number, zone: string) {
  const epoch = typeof value === 'number' ? value : new Date(value).getTime();
  return Temporal.Instant.fromEpochMilliseconds(epoch).toZonedDateTimeISO(zone);
}

export function dateKeyAt(value: Date | string | number, zone: string) {
  return zoned(value, zone).toPlainDate().toString();
}

export function wallInput(value: string | null, zone: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return zoned(value, zone).toPlainDateTime().toString({ smallestUnit: 'minute' });
}

// datetime-local omits the offset and seconds. Preserve the actual recorded
// instant when editing other fields, including during a repeated hour.
export function deadlineInstant(value: string, zone: string, previous?: string | null) {
  if (!value) return '';
  if (previous && wallInput(previous, zone) === value) return previous;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) throw new Error('Choose a valid date and time.');
  let local;
  try {
    local = Temporal.PlainDateTime.from(value);
  } catch {
    throw new Error('Choose a valid date and time.');
  }
  try {
    return local.toZonedDateTime(zone, { disambiguation: 'reject' }).toInstant().toString({ smallestUnit: 'millisecond' });
  } catch {
    throw new Error(`This time occurs twice or does not exist in ${zone}. Choose another time or switch to UTC in Settings.`);
  }
}

export function civilDayWindow(date: Date, zone: string) {
  const day = zoned(date, zone).toPlainDate();
  return {
    todayStart: new Date(day.toZonedDateTime(zone).epochMilliseconds),
    tomorrowStart: new Date(day.add({ days: 1 }).toZonedDateTime(zone).epochMilliseconds),
  };
}

export function checklistDeadline(start: string, days: number, zone: string) {
  const day = Temporal.PlainDate.from(start).add({ days });
  return deadlineInstant(day.toString() + 'T23:59', zone);
}
