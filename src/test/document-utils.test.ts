import { describe, expect, it } from 'vitest';

import { getDocumentQuickViewCounts, matchesDocumentQuickView, uniqueDocumentCategories } from '@/lib/legalos/document-utils';

describe('document quick views', () => {
  it('counts review, final and archived statuses without double-counting', () => {
    const counts = getDocumentQuickViewCounts([
      { status: 'draft' },
      { status: 'RECEIVED' },
      { status: 'final' },
      { status: 'archived' },
      { status: 'reviewed' },
    ]);

    expect(counts).toEqual({ all: 5, review: 2, final: 1, archived: 1 });
  });

  it('treats whitespace and status casing consistently', () => {
    expect(matchesDocumentQuickView(' Draft ', 'review')).toBe(true);
    expect(matchesDocumentQuickView('FINAL', 'final')).toBe(true);
    expect(matchesDocumentQuickView('reviewed', 'review')).toBe(false);
  });

  it('deduplicates category labels and excludes standard folders case-insensitively', () => {
    expect(uniqueDocumentCategories(['costs agreement', 'Costs Agreement', 'court_documents', '  '], ['Court Documents']))
      .toEqual(['Costs Agreement']);
  });
});
