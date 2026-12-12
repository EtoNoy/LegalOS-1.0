export type DocumentQuickView = 'all' | 'review' | 'final' | 'archived';

type DocumentStatusRecord = { status: string };

export function matchesDocumentQuickView(status: string, view: DocumentQuickView): boolean {
  const normalized = status.trim().toLowerCase();
  if (view === 'all') return true;
  if (view === 'review') return normalized === 'draft' || normalized === 'received';
  return normalized === view;
}

export function getDocumentQuickViewCounts<T extends DocumentStatusRecord>(documents: T[]) {
  return documents.reduce(
    (counts, document) => {
      counts.all += 1;
      if (matchesDocumentQuickView(document.status, 'review')) counts.review += 1;
      if (matchesDocumentQuickView(document.status, 'final')) counts.final += 1;
      if (matchesDocumentQuickView(document.status, 'archived')) counts.archived += 1;
      return counts;
    },
    { all: 0, review: 0, final: 0, archived: 0 },
  );
}

export function uniqueDocumentCategories(categories: string[], standardFolders: string[]): string[] {
  const standard = new Set(standardFolders.map(folder => folder.trim().toLowerCase()));
  return [...new Set(
    categories
      .map(category => category.trim().replaceAll('_', ' ').replace(/\\b\\w/g, letter => letter.toUpperCase()))
      .filter(category => category.length > 0 && !standard.has(category.toLowerCase())),
  )].sort((a, b) => a.localeCompare(b));
}
