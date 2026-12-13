export type DocumentQuickView = 'all' | 'review' | 'final' | 'archived' | 'uncategorised';

type DocumentStatusRecord = { status: string };

export function matchesDocumentQuickView(status: string, view: DocumentQuickView, category?: string | null): boolean {
  const normalized = status.trim().toLowerCase();
  if (view === 'all') return true;
  if (view === 'uncategorised') return !category?.trim();
  if (view === 'review') return normalized === 'draft' || normalized === 'received';
  return normalized === view;
}

export function getDocumentQuickViewCounts<T extends DocumentStatusRecord & { category?: string | null }>(documents: T[]) {
  return documents.reduce(
    (counts, document) => {
      counts.all += 1;
      if (matchesDocumentQuickView(document.status, 'review')) counts.review += 1;
      if (matchesDocumentQuickView(document.status, 'final')) counts.final += 1;
      if (matchesDocumentQuickView(document.status, 'archived')) counts.archived += 1;
      if (matchesDocumentQuickView(document.status, 'uncategorised', document.category)) counts.uncategorised += 1;
      return counts;
    },
    { all: 0, review: 0, final: 0, archived: 0, uncategorised: 0 },
  );
}

export function uniqueDocumentCategories(categories: string[], standardFolders: string[]): string[] {
  const standard = new Set(standardFolders.map(folder => folder.trim().toLowerCase()));
  return [...new Set(
    categories
      .map(category => category.trim().replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()))
      .filter(category => category.length > 0 && !standard.has(category.toLowerCase())),
  )].sort((a, b) => a.localeCompare(b));
}

type DocumentCsvRow = {
  name: string;
  category: string;
  status: string;
  client: string;
  matter: string;
  matterReference: string;
  createdAt: string;
  id: string;
};

function csvCell(value: string): string {
  const safeValue = /^[\u0000-\u0020]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

export function buildDocumentCsv(rows: DocumentCsvRow[]): string {
  const headers = ['Document', 'Category', 'Status', 'Client', 'Matter', 'Matter reference', 'Date added', 'Record ID'];
  const lines = rows.map(row => [
    row.name,
    row.category,
    row.status,
    row.client,
    row.matter,
    row.matterReference,
    row.createdAt,
    row.id,
  ]);
  return [headers, ...lines].map(line => line.map(value => csvCell(value ?? '')).join(',')).join('\r\n');
}


export function compareDocumentDates(a: string, b: string, direction: 'asc' | 'desc' = 'desc'): number {
  const aTime = Date.parse(a);
  const bTime = Date.parse(b);
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);
  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;
  return direction === 'asc' ? aTime - bTime : bTime - aTime;
}

export function formatDocumentDate(value: string, includeTime = false): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date unavailable';
  return date.toLocaleString('en-AU', includeTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' });
}
