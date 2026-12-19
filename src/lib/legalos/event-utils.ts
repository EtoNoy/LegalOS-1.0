import { dateKeyAt } from './scheduling';
export const EVENT_KINDS = ['mention', 'hearing', 'sentence', 'bail', 'trial', 'conference', 'filing_deadline', 'disclosure_due', 'other'] as const;
export const EVENT_STATUSES = ['scheduled', 'adjourned', 'completed', 'vacated'] as const;
export const BAIL_STATUSES = ['n/a', 'bail', 'remand', 'none'] as const;
export const LEGAL_AID_STATUSES = ['none', 'applied', 'granted', 'refused'] as const;
export const DISCLOSURE_STATUSES = ['not_requested', 'requested', 'part_received', 'received'] as const;

export type EventKind = (typeof EVENT_KINDS)[number];
export type EventStatus = (typeof EVENT_STATUSES)[number];

export type EventKindFilter = 'all' | EventKind;

export function filterEventsByKind<T extends { kind: string }>(events: T[], filter: EventKindFilter): T[] {
  return filter === 'all' ? events : events.filter(event => event.kind === filter);
}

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

/** Court-event end times must be strictly later than their start times. */
export function isValidEventInterval(startsAt: string, endsAt?: string | null): boolean {
  const start = new Date(startsAt).getTime();
  if (!Number.isFinite(start)) return false;
  if (endsAt == null) return true;
  const end = new Date(endsAt).getTime();
  return Number.isFinite(end) && end > start;
}

const HOUR = 3600 * 1000;

/** Only a scheduled date is still active. An adjourned date is historical; its replacement is a new scheduled record. */
export function isActiveEvent(event: Pick<EventLike, 'status'>) {
  return event.status === 'scheduled';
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

/** Scheduled dates whose start time has passed without an outcome being recorded. */
export function overdueEvents<T extends EventLike>(events: T[], now: Date = new Date()) {
  return events
    .filter(event => event.status === 'scheduled' && Number.isFinite(new Date(event.starts_at).getTime()) && new Date(event.starts_at).getTime() < now.getTime())
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}

export function nextEventForMatter<T extends EventLike>(events: T[], matterId: string, now: Date = new Date()) {
  return upcomingEvents(events.filter(event => event.matter_id === matterId), now)[0] ?? null;
}

export function formatEventWhen(startsAt: string, now: Date = new Date(), zone?: string) {
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  const time = date.toLocaleTimeString('en-AU', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
  const startOfDay = (value: Date) => zone ? Date.parse(dateKeyAt(value, zone)) : new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOfDay(date) - startOfDay(now)) / (24 * HOUR));
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days === -1) return `Yesterday ${time}`;
  return `${date.toLocaleDateString('en-AU', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}


export type AssignedCourtEvent = {
  id: string;
  starts_at: string;
  ends_at?: string | null;
  status: string;
  kind?: string;
  responsible_user_id?: string | null;
};

/**
 * Finds possible double-bookings for the same matter-responsible solicitor.
 * Missing end times are not guessed: they only conflict with another event
 * at the exact same start time, or when that start falls inside a known interval.
 */
export function findCourtDateConflicts<T extends AssignedCourtEvent>(events: T[]) {
  const scheduled = events.filter(event =>
    event.status === 'scheduled' &&
    event.kind !== 'filing_deadline' &&
    event.kind !== 'disclosure_due' &&
    !!event.responsible_user_id &&
    Number.isFinite(new Date(event.starts_at).getTime()),
  );
  const conflicts: Array<{ first: T; second: T; responsibleUserId: string }> = [];

  for (let i = 0; i < scheduled.length; i += 1) {
    const first = scheduled[i]!;
    const firstStart = new Date(first.starts_at).getTime();
    const firstEnd = first.ends_at ? new Date(first.ends_at).getTime() : null;
    for (let j = i + 1; j < scheduled.length; j += 1) {
      const second = scheduled[j]!;
      if (first.responsible_user_id !== second.responsible_user_id) continue;
      const secondStart = new Date(second.starts_at).getTime();
      const secondEnd = second.ends_at ? new Date(second.ends_at).getTime() : null;
      if (!Number.isFinite(secondStart)) continue;

      const sameStart = firstStart === secondStart;
      const secondStartsDuringFirst = firstEnd !== null && secondStart >= firstStart && secondStart < firstEnd;
      const firstStartsDuringSecond = secondEnd !== null && firstStart >= secondStart && firstStart < secondEnd;
      if (sameStart || secondStartsDuringFirst || firstStartsDuringSecond) {
        conflicts.push({ first, second, responsibleUserId: first.responsible_user_id! });
      }
    }
  }

  return conflicts;
}
