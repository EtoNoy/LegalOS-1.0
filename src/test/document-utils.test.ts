import { describe, expect, it } from 'vitest';

import { buildDocumentCsv, compareDocumentDates, formatDocumentDate, getDocumentQuickViewCounts, matchesDocumentQuickView, uniqueDocumentCategories } from '@/lib/legalos/document-utils';

describe('document quick views', () => {
  it('counts review, final and archived statuses without double-counting', () => {
    const counts = getDocumentQuickViewCounts([
      { status: 'draft', category: 'Drafts' },
      { status: 'RECEIVED', category: null },
      { status: 'final', category: 'Client documents' },
      { status: 'archived', category: '' },
      { status: 'reviewed', category: 'Evidence' },
    ]);

    expect(counts).toEqual({ all: 5, review: 2, final: 1, archived: 1, uncategorised: 2 });
  });

  it('treats whitespace and status casing consistently', () => {
    expect(matchesDocumentQuickView(' Draft ', 'review')).toBe(true);
    expect(matchesDocumentQuickView('FINAL', 'final')).toBe(true);
    expect(matchesDocumentQuickView('reviewed', 'review')).toBe(false);
    expect(matchesDocumentQuickView('final', 'uncategorised', null)).toBe(true);
    expect(matchesDocumentQuickView('draft', 'uncategorised', '   ')).toBe(true);
    expect(matchesDocumentQuickView('draft', 'uncategorised', 'Court documents')).toBe(false);
  });

  it('deduplicates category labels and excludes standard folders case-insensitively', () => {
    expect(uniqueDocumentCategories(['costs agreement', 'Costs Agreement', 'court_documents', '  '], ['Court Documents']))
      .toEqual(['Costs Agreement']);
  });
});

describe('document CSV export', () => {
  it('quotes fields and preserves commas, quotes and line breaks', () => {
    const csv = buildDocumentCsv([{
      name: 'Client, "signed" agreement',
      category: 'Client documents',
      status: 'Final',
      client: 'Alex Example',
      matter: 'Sale\nsettlement',
      matterReference: 'MAT-01',
      createdAt: '2026-12-12T10:00:00Z',
      id: 'doc-1',
    }]);

    expect(csv).toContain('"Client, ""signed"" agreement"');
    expect(csv).toContain('"Sale\nsettlement"');
  });

  it('neutralises spreadsheet formulas in untrusted document metadata', () => {
    const csv = buildDocumentCsv([{
      name: '=HYPERLINK("https://example.invalid","open")',
      category: '+SUM(1,1)',
      status: '-1+1',
      client: '@SUM(A1:A2)',
      matter: '',
      matterReference: '',
      createdAt: '',
      id: 'doc-2',
    }]);

    expect(csv).toContain(String.raw`"'=HYPERLINK(""https://example.invalid"",""open"")"`);
    expect(csv).toContain(String.raw`"'+SUM(1,1)"`);
    expect(csv).toContain(String.raw`"'-1+1"`);
    expect(csv).toContain(String.raw`"'@SUM(A1:A2)"`);
  });
});


describe('document date handling', () => {
  it('sorts valid dates in either direction and keeps invalid dates last', () => {
    const values = ['not-a-date', '2026-12-10T00:00:00Z', '2026-12-12T00:00:00Z'];
    expect([...values].sort((a, b) => compareDocumentDates(a, b, 'desc'))).toEqual([values[2], values[1], values[0]]);
    expect([...values].sort((a, b) => compareDocumentDates(a, b, 'asc'))).toEqual([values[1], values[2], values[0]]);
  });

  it('shows a clear fallback for malformed dates', () => {
    expect(formatDocumentDate('not-a-date')).toBe('Date unavailable');
    expect(formatDocumentDate('2026-12-12T10:30:00Z')).not.toBe('Date unavailable');
  });
});
