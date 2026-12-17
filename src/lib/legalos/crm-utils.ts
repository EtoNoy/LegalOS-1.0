export type DuplicateContactRecord = { id: string; name: string; email: string | null; phone: string | null };

/** Format a local calendar date without converting it through UTC. */
export function getLocalDateKey(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parse date-only values as local calendar dates; timestamps retain their actual instant. */
export function parseLocalDateValue(value: string): Date | null {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Inclusive date-only filters interpreted in the user's local time zone. */
export function isWithinLocalDateRange(value: string, from?: string, to?: string): boolean {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return false;
  const start = from ? new Date(`${from}T00:00:00`).getTime() : null;
  const end = to ? new Date(`${to}T23:59:59.999`).getTime() : null;
  if ((from && !Number.isFinite(start)) || (to && !Number.isFinite(end))) return false;
  if (start !== null && end !== null && start > end) return false;
  return (start === null || timestamp >= start) && (end === null || timestamp <= end);
}

export function findPossibleDuplicateContacts<T extends DuplicateContactRecord>(records: T[], email: string | null | undefined, phone: string | null | undefined, excludeId?: string): T[] {
  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const normalizedPhone = normalizePhoneForDuplicateCheck(phone);
  if (!normalizedEmail && normalizedPhone.length < 6) return [];
  return records.filter(client => {
    if (client.id === excludeId) return false;
    const sameEmail = !!normalizedEmail && (client.email ?? '').trim().toLowerCase() === normalizedEmail;
    const existingPhone = normalizePhoneForDuplicateCheck(client.phone);
    const samePhone = normalizedPhone.length >= 6 && existingPhone.length >= 6 && existingPhone === normalizedPhone;
    return sameEmail || samePhone;
  }).slice(0, 3);
}

export function findPossibleDuplicateClients<T extends DuplicateContactRecord>(clients: T[], email: string | null | undefined, phone: string | null | undefined, excludeId?: string): T[] {
  return findPossibleDuplicateContacts(clients, email, phone, excludeId);
}

export function normalizePhoneForDuplicateCheck(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (/^0061\d{9}$/.test(digits)) return digits.slice(2);
  if (/^61\d{9}$/.test(digits)) return digits;
  if (/^610\d{9}$/.test(digits)) return `61${digits.slice(3)}`;
  if (/^0\d{9}$/.test(digits)) return `61${digits.slice(1)}`;
  return digits;
}

const enquiryStatuses = new Set(['new', 'contacted', 'consultation_booked', 'converted', 'declined']);

export function canManuallySetEnquiryStatus(currentStatus: string, nextStatus: string): boolean {
  if (!enquiryStatuses.has(nextStatus)) return false;
  if (nextStatus === 'converted' && currentStatus !== 'converted') return false;
  return true;
}

export type EnquiryQuickView = 'all' | 'follow_up' | 'consultations' | 'closed';

type EnquiryQuickViewRecord = { status: string; created_at: string };

export function matchesEnquiryQuickView(
  status: string,
  createdAt: string,
  view: EnquiryQuickView,
  now = Date.now(),
): boolean {
  const normalizedStatus = status.trim().toLowerCase();
  const isClosed = normalizedStatus === 'converted' || normalizedStatus === 'declined';
  if (view === 'all') return true;
  if (view === 'closed') return isClosed;
  if (view === 'consultations') return normalizedStatus === 'consultation_booked';
  if (isClosed) return false;
  const createdAtMs = new Date(createdAt).getTime();
  return Number.isFinite(createdAtMs) && now - createdAtMs >= 48 * 60 * 60 * 1000;
}

export function getEnquiryQuickViewCounts<T extends EnquiryQuickViewRecord>(enquiries: T[], now = Date.now()) {
  return enquiries.reduce(
    (counts, enquiry) => {
      counts.all += 1;
      if (matchesEnquiryQuickView(enquiry.status, enquiry.created_at, 'follow_up', now)) counts.follow_up += 1;
      if (matchesEnquiryQuickView(enquiry.status, enquiry.created_at, 'consultations', now)) counts.consultations += 1;
      if (matchesEnquiryQuickView(enquiry.status, enquiry.created_at, 'closed', now)) counts.closed += 1;
      return counts;
    },
    { all: 0, follow_up: 0, consultations: 0, closed: 0 },
  );
}

function crmCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildCrmCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map(row => row.map(crmCsvCell).join(',')).join('\r\n');
}

export function getEnquiryAge(createdAt: string, now = Date.now()) {
  const createdAtMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdAtMs)) return { label: 'Date unavailable', stale: false, hours: null as number | null };
  const hours = Math.max(0, Math.floor((now - createdAtMs) / 3_600_000));
  if (hours < 24) return { label: hours < 1 ? 'Just received' : `${hours}h`, stale: false, hours };
  const days = Math.floor(hours / 24);
  return { label: `${days}d`, stale: days >= 2, hours };
}

export function sortEnquiriesByAttention<T extends { status: string; created_at: string }>(enquiries: T[]): T[] {
  return [...enquiries].sort((a, b) => {
    const aClosed = ['converted', 'declined'].includes(a.status.trim().toLowerCase());
    const bClosed = ['converted', 'declined'].includes(b.status.trim().toLowerCase());
    if (aClosed !== bClosed) return Number(aClosed) - Number(bClosed);
    const aDate = new Date(a.created_at).getTime();
    const bDate = new Date(b.created_at).getTime();
    const aValid = Number.isFinite(aDate);
    const bValid = Number.isFinite(bDate);
    if (aValid !== bValid) return aValid ? -1 : 1;
    if (!aValid) return 0;
    return aClosed ? bDate - aDate : aDate - bDate;
  });
}

export type ClientActivityFilter = 'all' | 'internal_note' | 'email' | 'phone' | 'meeting' | 'other';

type ClientActivityRecord = {
  channel: string;
  direction: string;
  subject: string | null;
  body: string | null;
  occurred_at: string;
  matter_id: string | null;
};

export function filterClientActivities<T extends ClientActivityRecord>(
  activities: T[],
  search: string,
  filter: ClientActivityFilter = 'all',
): T[] {
  const term = search.trim().toLocaleLowerCase();
  return activities.filter(activity => {
    if (filter !== 'all' && activity.channel !== filter) return false;
    if (!term) return true;
    return [activity.subject ?? '', activity.body ?? '', activity.channel, activity.direction, activity.matter_id ?? '']
      .join(' ').toLocaleLowerCase().includes(term);
  });
}


export type ClientMatterStatusFilter = 'all' | 'open' | 'new' | 'in_progress' | 'awaiting_client' | 'in_review' | 'closed';

type ClientMatterRecord = {
  title: string;
  reference: string | null;
  practice_area: string | null;
  status: string;
};

export function filterClientMatters<T extends ClientMatterRecord>(
  matters: T[],
  search: string,
  statusFilter: ClientMatterStatusFilter = 'all',
): T[] {
  const term = search.trim().toLocaleLowerCase();
  return matters.filter(matter => {
    const status = matter.status.trim().toLowerCase();
    if (statusFilter === 'open' && status === 'closed') return false;
    if (statusFilter !== 'all' && statusFilter !== 'open' && status !== statusFilter) return false;
    if (!term) return true;
    return [matter.title, matter.reference ?? '', matter.practice_area ?? '', matter.status]
      .join(' ').toLocaleLowerCase().includes(term);
  });
}

/** Build a PostgREST `or` filter matching any column against a free-text term. Characters that would alter filter syntax are removed. */
export function buildSearchOrFilter(columns: string[], term: string): string | null {
  const safe = term.replace(/[,()"'\\%*_:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (safe.length < 2) return null;
  return columns.map(column => `${column}.ilike.*${safe}*`).join(',');
}

/** Next sequential matter reference for a year, e.g. 2026-007, from existing references. */
export function nextMatterReference(existing: Array<string | null>, year = new Date().getFullYear()): string {
  const pattern = new RegExp(`^${year}-(\\d{1,6})export type DuplicateContactRecord = { id: string; name: string; email: string | null; phone: string | null };

/** Format a local calendar date without converting it through UTC. */
export function getLocalDateKey(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parse date-only values as local calendar dates; timestamps retain their actual instant. */
export function parseLocalDateValue(value: string): Date | null {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Inclusive date-only filters interpreted in the user's local time zone. */
export function isWithinLocalDateRange(value: string, from?: string, to?: string): boolean {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return false;
  const start = from ? new Date(`${from}T00:00:00`).getTime() : null;
  const end = to ? new Date(`${to}T23:59:59.999`).getTime() : null;
  if ((from && !Number.isFinite(start)) || (to && !Number.isFinite(end))) return false;
  if (start !== null && end !== null && start > end) return false;
  return (start === null || timestamp >= start) && (end === null || timestamp <= end);
}

export function findPossibleDuplicateContacts<T extends DuplicateContactRecord>(records: T[], email: string | null | undefined, phone: string | null | undefined, excludeId?: string): T[] {
  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const normalizedPhone = normalizePhoneForDuplicateCheck(phone);
  if (!normalizedEmail && normalizedPhone.length < 6) return [];
  return records.filter(client => {
    if (client.id === excludeId) return false;
    const sameEmail = !!normalizedEmail && (client.email ?? '').trim().toLowerCase() === normalizedEmail;
    const existingPhone = normalizePhoneForDuplicateCheck(client.phone);
    const samePhone = normalizedPhone.length >= 6 && existingPhone.length >= 6 && existingPhone === normalizedPhone;
    return sameEmail || samePhone;
  }).slice(0, 3);
}

export function findPossibleDuplicateClients<T extends DuplicateContactRecord>(clients: T[], email: string | null | undefined, phone: string | null | undefined, excludeId?: string): T[] {
  return findPossibleDuplicateContacts(clients, email, phone, excludeId);
}

export function normalizePhoneForDuplicateCheck(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (/^0061\d{9}$/.test(digits)) return digits.slice(2);
  if (/^61\d{9}$/.test(digits)) return digits;
  if (/^610\d{9}$/.test(digits)) return `61${digits.slice(3)}`;
  if (/^0\d{9}$/.test(digits)) return `61${digits.slice(1)}`;
  return digits;
}

const enquiryStatuses = new Set(['new', 'contacted', 'consultation_booked', 'converted', 'declined']);

export function canManuallySetEnquiryStatus(currentStatus: string, nextStatus: string): boolean {
  if (!enquiryStatuses.has(nextStatus)) return false;
  if (nextStatus === 'converted' && currentStatus !== 'converted') return false;
  return true;
}

export type EnquiryQuickView = 'all' | 'follow_up' | 'consultations' | 'closed';

type EnquiryQuickViewRecord = { status: string; created_at: string };

export function matchesEnquiryQuickView(
  status: string,
  createdAt: string,
  view: EnquiryQuickView,
  now = Date.now(),
): boolean {
  const normalizedStatus = status.trim().toLowerCase();
  const isClosed = normalizedStatus === 'converted' || normalizedStatus === 'declined';
  if (view === 'all') return true;
  if (view === 'closed') return isClosed;
  if (view === 'consultations') return normalizedStatus === 'consultation_booked';
  if (isClosed) return false;
  const createdAtMs = new Date(createdAt).getTime();
  return Number.isFinite(createdAtMs) && now - createdAtMs >= 48 * 60 * 60 * 1000;
}

export function getEnquiryQuickViewCounts<T extends EnquiryQuickViewRecord>(enquiries: T[], now = Date.now()) {
  return enquiries.reduce(
    (counts, enquiry) => {
      counts.all += 1;
      if (matchesEnquiryQuickView(enquiry.status, enquiry.created_at, 'follow_up', now)) counts.follow_up += 1;
      if (matchesEnquiryQuickView(enquiry.status, enquiry.created_at, 'consultations', now)) counts.consultations += 1;
      if (matchesEnquiryQuickView(enquiry.status, enquiry.created_at, 'closed', now)) counts.closed += 1;
      return counts;
    },
    { all: 0, follow_up: 0, consultations: 0, closed: 0 },
  );
}

function crmCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildCrmCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map(row => row.map(crmCsvCell).join(',')).join('\r\n');
}

export function getEnquiryAge(createdAt: string, now = Date.now()) {
  const createdAtMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdAtMs)) return { label: 'Date unavailable', stale: false, hours: null as number | null };
  const hours = Math.max(0, Math.floor((now - createdAtMs) / 3_600_000));
  if (hours < 24) return { label: hours < 1 ? 'Just received' : `${hours}h`, stale: false, hours };
  const days = Math.floor(hours / 24);
  return { label: `${days}d`, stale: days >= 2, hours };
}

export function sortEnquiriesByAttention<T extends { status: string; created_at: string }>(enquiries: T[]): T[] {
  return [...enquiries].sort((a, b) => {
    const aClosed = ['converted', 'declined'].includes(a.status.trim().toLowerCase());
    const bClosed = ['converted', 'declined'].includes(b.status.trim().toLowerCase());
    if (aClosed !== bClosed) return Number(aClosed) - Number(bClosed);
    const aDate = new Date(a.created_at).getTime();
    const bDate = new Date(b.created_at).getTime();
    const aValid = Number.isFinite(aDate);
    const bValid = Number.isFinite(bDate);
    if (aValid !== bValid) return aValid ? -1 : 1;
    if (!aValid) return 0;
    return aClosed ? bDate - aDate : aDate - bDate;
  });
}

export type ClientActivityFilter = 'all' | 'internal_note' | 'email' | 'phone' | 'meeting' | 'other';

type ClientActivityRecord = {
  channel: string;
  direction: string;
  subject: string | null;
  body: string | null;
  occurred_at: string;
  matter_id: string | null;
};

export function filterClientActivities<T extends ClientActivityRecord>(
  activities: T[],
  search: string,
  filter: ClientActivityFilter = 'all',
): T[] {
  const term = search.trim().toLocaleLowerCase();
  return activities.filter(activity => {
    if (filter !== 'all' && activity.channel !== filter) return false;
    if (!term) return true;
    return [activity.subject ?? '', activity.body ?? '', activity.channel, activity.direction, activity.matter_id ?? '']
      .join(' ').toLocaleLowerCase().includes(term);
  });
}


export type ClientMatterStatusFilter = 'all' | 'open' | 'new' | 'in_progress' | 'awaiting_client' | 'in_review' | 'closed';

type ClientMatterRecord = {
  title: string;
  reference: string | null;
  practice_area: string | null;
  status: string;
};

export function filterClientMatters<T extends ClientMatterRecord>(
  matters: T[],
  search: string,
  statusFilter: ClientMatterStatusFilter = 'all',
): T[] {
  const term = search.trim().toLocaleLowerCase();
  return matters.filter(matter => {
    const status = matter.status.trim().toLowerCase();
    if (statusFilter === 'open' && status === 'closed') return false;
    if (statusFilter !== 'all' && statusFilter !== 'open' && status !== statusFilter) return false;
    if (!term) return true;
    return [matter.title, matter.reference ?? '', matter.practice_area ?? '', matter.status]
      .join(' ').toLocaleLowerCase().includes(term);
  });
}

/** Build a PostgREST `or` filter matching any column against a free-text term. Characters that would alter filter syntax are removed. */
export function buildSearchOrFilter(columns: string[], term: string): string | null {
  const safe = term.replace(/[,()"'\\%*_:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (safe.length < 2) return null;
  return columns.map(column => `${column}.ilike.*${safe}*`).join(',');
}

/** Next sequential matter reference for a year, e.g. 2026-007, from existing references. */
export function nextMatterReference(existing: Array<string | null>, year = new Date().getFullYear()): string {
  );
  const highest = existing.reduce((max, reference) => {
    const match = reference ? pattern.exec(reference.trim()) : null;
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${year}-${String(highest + 1).padStart(3, '0')}`;
}


/** Canonicalise a firm's practice-area labels without changing their display casing. */
export function normalizePracticeAreaKey(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/** Remove blank and case/spacing-equivalent practice-area labels while preserving first-seen order. */
export function normalizePracticeAreas(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const label = (value ?? '').trim().replace(/\s+/g, ' ');
    const key = normalizePracticeAreaKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(label);
  }
  return result;
}

/** An empty pipeline scope means all practice areas; otherwise match labels case-insensitively. */
export function pipelineMatchesPracticeArea(
  practiceArea: string | null | undefined,
  configuredAreas: string[],
): boolean {
  if (configuredAreas.length === 0) return true;
  const key = normalizePracticeAreaKey(practiceArea);
  return !!key && configuredAreas.some(area => normalizePracticeAreaKey(area) === key);
}
