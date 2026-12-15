import { describe, expect, it } from 'vitest';
import { buildIcs, foldLine, icsEscape, type FeedEvent } from '@/lib/legalos/ics-utils';

const event: FeedEvent = {
  id: '11111111-1111-1111-1111-111111111111', kind: 'mention', title: 'Mention', starts_at: '2026-12-20T23:30:00.000Z', ends_at: null,
  court: 'Murwillumbah Local Court', location: 'Court 1, level 2', updated_at: '2026-12-15T10:00:00.000Z',
  matter_title: 'R v Smith; assault', matter_reference: 'M-001', client_name: 'Jo Smith',
};

describe('ics utils', () => {
  it('escapes special characters', () => {
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('folds long lines at 75 octets without splitting characters', () => {
    const folded = foldLine('SUMMARY:' + 'é'.repeat(80));
    for (const part of folded.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe('SUMMARY:' + 'é'.repeat(80));
  });

  it('builds a calendar with alerts and a default one hour length', () => {
    const ics = buildIcs([event], 'Frontline court dates');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('UID:11111111-1111-1111-1111-111111111111@legalos');
    expect(ics).toContain('DTSTART:20261220T233000Z');
    expect(ics).toContain('DTEND:20261221T003000Z');
    expect(ics).toContain('SUMMARY:Mention: Jo Smith');
    expect(ics).toContain('LOCATION:Murwillumbah Local Court\\, Court 1\\, level 2');
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(3);
    expect(ics).toContain('TRIGGER:-P1D');
    expect(ics).not.toContain('\n\n');
  });

  it('skips events with invalid dates', () => {
    expect(buildIcs([{ ...event, starts_at: 'nope' }])).not.toContain('BEGIN:VEVENT');
  });
});
