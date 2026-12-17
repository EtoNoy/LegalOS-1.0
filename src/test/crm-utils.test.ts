import { describe, expect, it } from 'vitest';

import { buildCrmCsv, isWithinLocalDateRange, getLocalDateKey, parseLocalDateValue, filterClientActivities, filterClientMatters, canManuallySetEnquiryStatus, findPossibleDuplicateClients, findPossibleDuplicateContacts, getEnquiryAge, getEnquiryQuickViewCounts, matchesEnquiryQuickView, normalizePhoneForDuplicateCheck, sortEnquiriesByAttention } from '@/lib/legalos/crm-utils';

describe('phone duplicate matching', () => {
  it('matches Australian national and international mobile formats', () => {
    expect(normalizePhoneForDuplicateCheck('0412 345 678')).toBe('61412345678');
    expect(normalizePhoneForDuplicateCheck('+61 412 345 678')).toBe('61412345678');
    expect(normalizePhoneForDuplicateCheck('0061 412 345 678')).toBe('61412345678');
  });

  it('normalizes Australian landlines with optional trunk zero', () => {
    expect(normalizePhoneForDuplicateCheck('(02) 1234 5678')).toBe('61212345678');
    expect(normalizePhoneForDuplicateCheck('+61 (0) 2 1234 5678')).toBe('61212345678');
  });

  it('strips punctuation but leaves non-Australian country codes intact', () => {
    expect(normalizePhoneForDuplicateCheck('+1 (415) 555-0100')).toBe('14155550100');
    expect(normalizePhoneForDuplicateCheck(null)).toBe('');
  });
});

describe('manual enquiry status changes', () => {
  it('allows normal pipeline progress without claiming a client was created', () => {
    expect(canManuallySetEnquiryStatus('new', 'contacted')).toBe(true);
    expect(canManuallySetEnquiryStatus('contacted', 'consultation_booked')).toBe(true);
    expect(canManuallySetEnquiryStatus('new', 'declined')).toBe(true);
  });

  it('blocks manually converting an enquiry without a linked client workflow', () => {
    expect(canManuallySetEnquiryStatus('new', 'converted')).toBe(false);
    expect(canManuallySetEnquiryStatus('consultation_booked', 'converted')).toBe(false);
  });

  it('preserves existing converted records but does not permit unknown statuses', () => {
    expect(canManuallySetEnquiryStatus('converted', 'converted')).toBe(true);
    expect(canManuallySetEnquiryStatus('new', 'unexpected')).toBe(false);
  });
});

describe('enquiry quick views', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');

  it('identifies open enquiries at least 48 hours old', () => {
    expect(matchesEnquiryQuickView('new', '2026-12-11T11:59:00Z', 'follow_up', now)).toBe(true);
    expect(matchesEnquiryQuickView('contacted', '2026-12-11T12:01:00Z', 'follow_up', now)).toBe(false);
  });

  it('excludes closed enquiries from follow-up even when old', () => {
    expect(matchesEnquiryQuickView('declined', '2026-12-01T00:00:00Z', 'follow_up', now)).toBe(false);
    expect(matchesEnquiryQuickView('converted', '2026-12-01T00:00:00Z', 'follow_up', now)).toBe(false);
  });

  it('separates consultations and closed records', () => {
    expect(matchesEnquiryQuickView('consultation_booked', '2026-12-13T10:00:00Z', 'consultations', now)).toBe(true);
    expect(matchesEnquiryQuickView('declined', '2026-12-13T10:00:00Z', 'closed', now)).toBe(true);
    expect(matchesEnquiryQuickView('contacted', '2026-12-13T10:00:00Z', 'closed', now)).toBe(false);
  });

  it('ignores invalid dates and counts each quick view from the same timestamp', () => {
    expect(matchesEnquiryQuickView('new', 'not-a-date', 'follow_up', now)).toBe(false);
    expect(getEnquiryQuickViewCounts([
      { status: 'new', created_at: '2026-12-10T10:00:00Z' },
      { status: 'consultation_booked', created_at: '2026-12-13T10:00:00Z' },
      { status: 'declined', created_at: '2026-12-01T00:00:00Z' },
    ], now)).toEqual({ all: 3, follow_up: 1, consultations: 1, closed: 1 });
  });
});

describe('CRM CSV export', () => {
  it('quotes commas, embedded quotes and line breaks', () => {
    const csv = buildCrmCsv(['Name', 'Notes'], [['Alex, Example', 'Said "hello"\nthen left']]);
    expect(csv).toBe('"Name","Notes"\r\n"Alex, Example","Said ""hello""\nthen left"');
  });

  it('neutralises formulas even when preceded by whitespace or control characters', () => {
    const csv = buildCrmCsv(['Name'], [
      ['=1+1'],
      ['  =HYPERLINK("https://example.invalid","open")'],
      ['\t@SUM(A1:A2)'],
      ['-2+3'],
      ['+cmd'],
    ]);
    expect(csv).toContain('"\'=1+1"');
    expect(csv).toContain('"\'  =HYPERLINK(""https://example.invalid"",""open"")"');
    expect(csv).toContain('"\'\t@SUM(A1:A2)"');
    expect(csv).toContain('"\'-2+3"');
    expect(csv).toContain('"\'+cmd"');
  });

  it('preserves ordinary values and renders nullish cells as empty strings', () => {
    expect(buildCrmCsv(['Name', 'Phone'], [['Alex', null]])).toBe('"Name","Phone"\r\n"Alex",""');
  });
});

describe('enquiry intake quality', () => {
  const clients = [
    { id: 'client-1', name: 'Alex Smith', email: 'alex@example.com', phone: '0412 345 678' },
    { id: 'client-2', name: 'Morgan Jones', email: 'morgan@example.com', phone: '02 1234 5678' },
    { id: 'client-3', name: 'Taylor Reed', email: null, phone: null },
  ];

  it('finds possible existing clients by normalised email or Australian phone', () => {
    expect(findPossibleDuplicateClients(clients, ' ALEX@example.com ', '')).toEqual([clients[0]]);
    expect(findPossibleDuplicateClients(clients, '', '+61 412 345 678')).toEqual([clients[0]]);
    expect(findPossibleDuplicateClients(clients, '', '0412 345 678', 'client-1')).toEqual([]);
    expect(findPossibleDuplicateClients(clients, '', '123')).toEqual([]);
  });

  it('uses the same contact matcher to identify duplicate enquiries without including the current record', () => {
    const enquiries = [
      { id: 'enquiry-1', name: 'Alex Smith', email: 'alex@example.com', phone: '0412 345 678', status: 'contacted', created_at: '2026-12-12T10:00:00Z' },
      { id: 'enquiry-2', name: 'Morgan Jones', email: 'morgan@example.com', phone: null, status: 'declined', created_at: '2026-12-11T10:00:00Z' },
    ];
    expect(findPossibleDuplicateContacts(enquiries, 'alex@example.com', '', 'enquiry-1')).toEqual([]);
    expect(findPossibleDuplicateContacts(enquiries, '', '+61 412 345 678')).toEqual([enquiries[0]]);
  });

  it('reports malformed enquiry timestamps without displaying NaN ages', () => {
    expect(getEnquiryAge('not-a-date', Date.parse('2026-12-13T12:00:00Z'))).toEqual({
      label: 'Date unavailable', stale: false, hours: null,
    });
  });

  it('sorts open enquiries oldest-first and keeps closed records after active work', () => {
    const records = [
      { id: 'new', status: 'new', created_at: '2026-12-13T10:00:00Z' },
      { id: 'declined', status: 'declined', created_at: '2026-12-01T10:00:00Z' },
      { id: 'old', status: 'contacted', created_at: '2026-12-10T10:00:00Z' },
      { id: 'converted', status: 'converted', created_at: '2026-12-12T10:00:00Z' },
    ];
    expect(sortEnquiriesByAttention(records).map(record => record.id)).toEqual(['old', 'new', 'converted', 'declined']);
  });
});

describe('client activity history filters', () => {
  const activities = [
    { id: 'a1', channel: 'email', direction: 'outbound', subject: 'Retainer agreement', body: 'Sent the draft agreement', occurred_at: '2026-12-12T10:00:00Z', matter_id: 'matter-1' },
    { id: 'a2', channel: 'internal_note', direction: 'internal', subject: 'Conflict check', body: 'Conflict check completed', occurred_at: '2026-12-11T10:00:00Z', matter_id: null },
    { id: 'a3', channel: 'phone', direction: 'inbound', subject: null, body: 'Client called about next steps', occurred_at: '2026-12-10T10:00:00Z', matter_id: 'matter-2' },
  ];

  it('filters by activity type while preserving source order', () => {
    expect(filterClientActivities(activities, '', 'email').map(item => item.id)).toEqual(['a1']);
  });

  it('searches subjects, details, direction and matter references case-insensitively', () => {
    expect(filterClientActivities(activities, 'RETainer').map(item => item.id)).toEqual(['a1']);
    expect(filterClientActivities(activities, 'inbound').map(item => item.id)).toEqual(['a3']);
    expect(filterClientActivities(activities, 'matter-2').map(item => item.id)).toEqual(['a3']);
  });

  it('treats whitespace-only search as empty and returns no records for unmatched terms', () => {
    expect(filterClientActivities(activities, '   ')).toHaveLength(3);
    expect(filterClientActivities(activities, 'no match')).toEqual([]);
  });
});


describe('client matter search and status filters', () => {
  const matters = [
    { id: 'm1', title: 'Purchase of property', reference: 'PROP-001', practice_area: 'Conveyancing', status: 'in_progress' },
    { id: 'm2', title: 'Estate planning', reference: null, practice_area: 'Wills & estates', status: 'awaiting_client' },
    { id: 'm3', title: 'Commercial lease', reference: 'COMM-009', practice_area: 'Commercial', status: 'closed' },
    { id: 'm4', title: 'Family property dispute', reference: 'FAM-003', practice_area: 'Family law', status: 'in_review' },
  ];
  it('searches matter title, reference and practice area without case sensitivity', () => {
    expect(filterClientMatters(matters, 'PROP-001').map(item => item.id)).toEqual(['m1']);
    expect(filterClientMatters(matters, 'WILLS').map(item => item.id)).toEqual(['m2']);
    expect(filterClientMatters(matters, 'family').map(item => item.id)).toEqual(['m4']);
  });
  it('filters open matters separately from each exact status', () => {
    expect(filterClientMatters(matters, '', 'open').map(item => item.id)).toEqual(['m1', 'm2', 'm4']);
    expect(filterClientMatters(matters, '', 'awaiting_client').map(item => item.id)).toEqual(['m2']);
    expect(filterClientMatters(matters, '', 'closed').map(item => item.id)).toEqual(['m3']);
  });
  it('combines search and status filters and handles whitespace', () => {
    expect(filterClientMatters(matters, 'property', 'open').map(item => item.id)).toEqual(['m1', 'm4']);
    expect(filterClientMatters(matters, '   ')).toHaveLength(4);
    expect(filterClientMatters(matters, 'missing')).toEqual([]);
  });
});

import { buildSearchOrFilter } from '@/lib/legalos/crm-utils';
describe('buildSearchOrFilter', () => {
  it('returns null for terms that are too short', () => {
    expect(buildSearchOrFilter(['name'], ' a ')).toBeNull();
  });
  it('matches every column and strips filter-breaking characters', () => {
    expect(buildSearchOrFilter(['name', 'email'], 'Smith,(x)%')).toBe('name.ilike.*Smith x*,email.ilike.*Smith x*');
  });
});

import { nextMatterReference } from '@/lib/legalos/crm-utils';
describe('nextMatterReference', () => {
  it('starts at 001 and ignores other formats', () => {
    expect(nextMatterReference([], 2026)).toBe('2026-001');
    expect(nextMatterReference(['MAT-2026-042', null, '2025-009'], 2026)).toBe('2026-001');
  });
  it('increments the highest number for the year', () => {
    expect(nextMatterReference(['2026-001', '2026-012', '2026-003'], 2026)).toBe('2026-013');
  });
});


describe('local calendar date handling', () => {
  it('formats the local calendar day without converting through UTC', () => {
    expect(getLocalDateKey(new Date(2026, 11, 17, 23, 30))).toBe('2026-12-17');
  });

  it('parses date-only values as local dates and validates impossible dates', () => {
    const date = parseLocalDateValue('2026-12-17');
    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(11);
    expect(date?.getDate()).toBe(17);
    expect(parseLocalDateValue('2026-02-30')).toBeNull();
    expect(parseLocalDateValue('not-a-date')).toBeNull();
  });

  it('preserves timestamp instants while parsing them for local display', () => {
    const value = '2026-12-17T13:00:00.000Z';
    expect(parseLocalDateValue(value)?.getTime()).toBe(Date.parse(value));
  });
});

describe('local date range filtering', () => {
  it('includes both selected local calendar dates and their full-day boundaries', () => {
    const firstMoment = new Date(2026, 11, 10, 0, 0, 0).toISOString();
    const lastMoment = new Date(2026, 11, 12, 23, 59, 59, 999).toISOString();
    expect(isWithinLocalDateRange(firstMoment, '2026-12-10', '2026-12-12')).toBe(true);
    expect(isWithinLocalDateRange(lastMoment, '2026-12-10', '2026-12-12')).toBe(true);
    expect(isWithinLocalDateRange(new Date(2026, 11, 9, 23, 59, 59, 999).toISOString(), '2026-12-10', '2026-12-12')).toBe(false);
    expect(isWithinLocalDateRange(new Date(2026, 11, 13, 0, 0, 0).toISOString(), '2026-12-10', '2026-12-12')).toBe(false);
  });

  it('supports open-ended ranges and rejects invalid or reversed inputs', () => {
    const timestamp = new Date(2026, 11, 11, 12).toISOString();
    expect(isWithinLocalDateRange(timestamp, '2026-12-10')).toBe(true);
    expect(isWithinLocalDateRange(timestamp, undefined, '2026-12-12')).toBe(true);
    expect(isWithinLocalDateRange('not a date')).toBe(false);
    expect(isWithinLocalDateRange(timestamp, '2026-12-12', '2026-12-10')).toBe(false);
    expect(isWithinLocalDateRange(timestamp, 'invalid')).toBe(false);
  });
});
