import { describe, expect, it } from 'vitest';
import { eventUrgency, filterEventsByKind, findCourtDateConflicts, formatEventWhen, isActiveEvent, isValidEventInterval, nextEventForMatter, overdueEvents, upcomingEvents } from '@/lib/legalos/event-utils';

const now = new Date('2026-12-15T10:00:00');
const at = (offsetHours: number) => new Date(now.getTime() + offsetHours * 3600 * 1000).toISOString();

describe('event utils', () => {
  it('filters court events by type without mutating the source collection', () => {
    const events = [
      { id: 'a', kind: 'hearing' },
      { id: 'b', kind: 'mention' },
      { id: 'c', kind: 'filing_deadline' },
    ];
    expect(filterEventsByKind(events, 'all')).toEqual(events);
    expect(filterEventsByKind(events, 'hearing').map(event => event.id)).toEqual(['a']);
    expect(filterEventsByKind(events, 'filing_deadline').map(event => event.id)).toEqual(['c']);
    expect(events).toHaveLength(3);
  });

  it('requires an optional end time to be strictly later than the start', () => {
    expect(isValidEventInterval(at(1))).toBe(true);
    expect(isValidEventInterval(at(1), at(2))).toBe(true);
    expect(isValidEventInterval(at(1), at(1))).toBe(false);
    expect(isValidEventInterval(at(2), at(1))).toBe(false);
    expect(isValidEventInterval('not a date', at(2))).toBe(false);
    expect(isValidEventInterval(at(1), 'not a date')).toBe(false);
  });

  it('classifies urgency around the 48 hour and 7 day boundaries', () => {
    expect(eventUrgency(at(-1), now)).toBe('past');
    expect(eventUrgency(at(1), now)).toBe('urgent');
    expect(eventUrgency(at(48), now)).toBe('urgent');
    expect(eventUrgency(at(49), now)).toBe('soon');
    expect(eventUrgency(at(24 * 7), now)).toBe('soon');
    expect(eventUrgency(at(24 * 7 + 1), now)).toBe('later');
    expect(eventUrgency('not a date', now)).toBe('later');
  });

  it('keeps only scheduled future events, soonest first', () => {
    const events = [
      { id: 'a', starts_at: at(72), status: 'scheduled' },
      { id: 'b', starts_at: at(5), status: 'scheduled' },
      { id: 'c', starts_at: at(2), status: 'vacated' },
      { id: 'd', starts_at: at(-3), status: 'scheduled' },
      { id: 'e', starts_at: at(1), status: 'completed' },
      { id: 'f', starts_at: at(4), status: 'adjourned' },
    ];
    expect(upcomingEvents(events, now).map(event => event.id)).toEqual(['b', 'a']);
    expect(isActiveEvent({ status: 'scheduled' })).toBe(true);
    expect(isActiveEvent({ status: 'adjourned' })).toBe(false);
    expect(isActiveEvent({ status: 'completed' })).toBe(false);
  });

  it('flags past scheduled events that still need an outcome, but not adjourned dates', () => {
    const events = [
      { id: 'a', starts_at: new Date(now.getTime() - 180 * 24 * 3600 * 1000).toISOString(), status: 'scheduled' },
      { id: 'b', starts_at: at(-2), status: 'scheduled' },
      { id: 'c', starts_at: at(-2), status: 'completed' },
      { id: 'd', starts_at: at(-2), status: 'adjourned' },
      { id: 'e', starts_at: at(4), status: 'scheduled' },
    ];
    expect(overdueEvents(events, now).map(event => event.id)).toEqual(['a', 'b']);
    expect(new Date(overdueEvents(events, now)[0]?.starts_at ?? now).getTime()).toBeLessThan(now.getTime() - 14 * 24 * 3600 * 1000);
  });

  it('detects an event starting inside another recorded interval even when its end time is unknown', () => {
    const events = [
      { id: 'a', starts_at: at(24), ends_at: at(26), status: 'scheduled', responsible_user_id: 'lawyer-1' },
      { id: 'b', starts_at: at(25), ends_at: null, status: 'scheduled', responsible_user_id: 'lawyer-1' },
    ];
    expect(findCourtDateConflicts(events).map(conflict => [conflict.first.id, conflict.second.id])).toEqual([['a', 'b']]);
  });

  it('finds the next scheduled date for a matter', () => {
    const events = [
      { id: 'a', matter_id: 'm1', starts_at: at(100), status: 'scheduled' },
      { id: 'b', matter_id: 'm1', starts_at: at(20), status: 'scheduled' },
      { id: 'c', matter_id: 'm1', starts_at: at(10), status: 'adjourned' },
      { id: 'd', matter_id: 'm2', starts_at: at(1), status: 'scheduled' },
    ];
    expect(nextEventForMatter(events, 'm1', now)?.id).toBe('b');
    expect(nextEventForMatter(events, 'm3', now)).toBeNull();
  });


  it('flags overlapping scheduled court dates for the same responsible solicitor only', () => {
    const events = [
      { id: 'a', starts_at: at(24), ends_at: at(26), status: 'scheduled', responsible_user_id: 'lawyer-1' },
      { id: 'b', starts_at: at(25), ends_at: at(27), status: 'scheduled', responsible_user_id: 'lawyer-1' },
      { id: 'c', starts_at: at(24), ends_at: at(26), status: 'scheduled', responsible_user_id: 'lawyer-2' },
      { id: 'd', starts_at: at(24), ends_at: at(26), status: 'completed', responsible_user_id: 'lawyer-1' },
      { id: 'e', starts_at: at(28), ends_at: at(29), status: 'scheduled', responsible_user_id: 'lawyer-1' },
      { id: 'f', starts_at: at(24), ends_at: at(26), status: 'scheduled', kind: 'filing_deadline', responsible_user_id: 'lawyer-1' },
    ];
    expect(findCourtDateConflicts(events).map(conflict => [conflict.first.id, conflict.second.id])).toEqual([['a', 'b']]);
  });

  it('flags exact start-time collisions when court dates have no recorded end time', () => {
    const events = [
      { id: 'a', starts_at: at(24), status: 'scheduled', responsible_user_id: 'lawyer-1' },
      { id: 'b', starts_at: at(24), status: 'scheduled', responsible_user_id: 'lawyer-1' },
      { id: 'c', starts_at: at(25), status: 'scheduled', responsible_user_id: 'lawyer-1' },
    ];
    expect(findCourtDateConflicts(events).map(conflict => [conflict.first.id, conflict.second.id])).toEqual([['a', 'b']]);
  });

  it('describes dates relative to today', () => {
    expect(formatEventWhen(at(1), now)).toMatch(/^Today/);
    expect(formatEventWhen(at(24), now)).toMatch(/^Tomorrow/);
    expect(formatEventWhen(at(-24), now)).toMatch(/^Yesterday/);
    expect(formatEventWhen('nope', now)).toBe('Invalid date');
  });
});
