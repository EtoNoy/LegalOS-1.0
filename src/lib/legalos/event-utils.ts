export const EVENT_KINDS = ['mention', 'hearing', 'sentence', 'bail', 'trial', 'conference', 'filing_deadline', 'disclosure_due', 'other'] as const;
export const EVENT_STATUSES = ['scheduled', 'adjourned', 'completed', 'vacated'] as const;
export const BAIL_STATUSES = ['n/a', 'bail', 'remand', 'none'] as const;
export const LEGAL_AID_STATUSES = ['none', 'applied', 'granted', 'refused'] as const;
export const DISCLOSURE_STATUSES = ['not_requested', 'requested', 'part_received', 'received'] as const;

export type EventKind = (typeof EVENT_KINDS)[number];
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  mention: 'Mention',
  hearing: 'Hearing',
  sentence: 'Sentence',
  bail: 'Bail application',
  trial: 'Trial',
  conference: 'Conference',
  filing_deadline: 'Filing deadline',
  disclosure_due: 'Disclosure due',
  other: 'Other',
};

export const BAIL_LABELS: Record<(typeof BAIL_STATUSES)[number], string> = { 'n/a': 'Not applicable', bail: 'On bail', remand: 'On remand', none: 'No bail set' };
export const LEGAL_AID_LABELS: Record<(typeof LEGAL_AID_STATUSES)[number], string> = { none: 'No grant', applied: 'Applied', granted: 'Granted', refused: 'Refused' };
export const DISCLOSURE_LABELS: Record<(typeof DISCLOSURE_STATUSES)[number], string> = { not_requested: 'Not requested', requested: 'Requested', part_received: 'Part received', received: 'Received' };

export type EventLike = { id: string; starts_at: string; status: string; matter_id?: string | null };
export type EventUrgency = 'past' | 'urgent' | 'soon' | 'later';

const HOUR = 3600 * 1000;

/** Whether the event still needs attention (it has not been completed or vacated). */
export function isActiveEvent(event: Pick<EventLike, 'status'>) {
  return event.status === 'scheduled' || event.status === 'adjourned';
}

export function eventUrgency(startsAt: string, now: Date = new Date()): EventUrgency {
  const start = new Date(startsAt).getTime();
  if (!Number.isFinite(start)) return 'later';
  const diff = start - now.getTime();
  if (diff < 0) return 'past';
  if (diff <= 48 * HOUR) return 'urgent';
  if (diff <= 7 * 24 * HOUR) return 'soon';
  return 'later';
}

export function upcomingEvents<T extends EventLike>(events: T[], now: Date = new Date()) {
  return events
    .filter(event => isActiveEvent(event) && Number.isFinite(new Date(event.starts_at).getTime()) && new Date(event.starts_at).getTime() >= now.getTime())
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}

/** Active events whose start time has passed without being completed, adjourned onward or vacated. */
export function overdueEvents<T extends EventLike>(events: T[], now: Date = new Date()) {
  return events
    .filter(event => event.status === 'scheduled' && Number.isFinite(new Date(event.starts_at).getTime()) && new Date(event.starts_at).getTime() < now.getTime())
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}

export function nextEventForMatter<T extends EventLike>(events: T[], matterId: string, now: Date = new Date()) {
  return upcomingEvents(events.filter(event => event.matter_id === matterId), now)[0] ?? null;
}

export function formatEventWhen(startsAt: string, now: Date = new Date()) {
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  const time = date.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  const startOfDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOfDay(date) - startOfDay(now)) / (24 * HOUR));
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days === -1) return `Yesterday ${time}`;
  return `${date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}
