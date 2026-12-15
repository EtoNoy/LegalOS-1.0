import { EVENT_KIND_LABELS, type EventKind } from './event-utils';

export type FeedEvent = {
  id: string; kind: string; title: string; starts_at: string; ends_at: string | null; court: string | null; location: string | null;
  updated_at: string; matter_title: string | null; matter_reference: string | null; client_name: string | null;
};

const icsDate = (value: Date) => value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
export const icsEscape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');

/** Fold a content line at 75 octets (RFC 5545), without splitting a UTF-8 character. */
export function foldLine(line: string) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > limit) { parts.push(current); current = ''; size = 0; limit = 74; }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

function summary(event: FeedEvent) {
  const kind = EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind;
  const who = event.client_name || event.matter_title || event.title;
  return `${kind}: ${who}`;
}

/** Calendar feed with three alerts per date: a week before, the day before and two hours before. */
export function buildIcs(events: FeedEvent[], calendarName = 'Court dates') {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LegalOS//Court dates//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(calendarName)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M'];
  for (const event of events) {
    const start = new Date(event.starts_at);
    if (Number.isNaN(start.getTime())) continue;
    const parsedEnd = event.ends_at ? new Date(event.ends_at) : null;
    const end = parsedEnd && !Number.isNaN(parsedEnd.getTime()) && parsedEnd > start ? parsedEnd : new Date(start.getTime() + 60 * 60 * 1000);
    const stamp = new Date(event.updated_at);
    const description = [event.matter_reference, event.matter_title].filter(Boolean).join(' · ');
    lines.push('BEGIN:VEVENT', `UID:${event.id}@legalos`, `DTSTAMP:${icsDate(Number.isNaN(stamp.getTime()) ? start : stamp)}`,
      `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`, `SUMMARY:${icsEscape(summary(event))}`);
    const location = [event.court, event.location].filter(Boolean).join(', ');
    if (location) lines.push(`LOCATION:${icsEscape(location)}`);
    if (description) lines.push(`DESCRIPTION:${icsEscape(description)}`);
    for (const [trigger, text] of [['-P7D', 'In 1 week'], ['-P1D', 'Tomorrow'], ['-PT2H', 'In 2 hours']] as const) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(`${text}: ${summary(event)}`)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
