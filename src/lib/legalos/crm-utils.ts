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
