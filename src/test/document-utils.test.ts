import { describe, expect, it } from 'vitest';

import { buildDocumentFilingManifestCsv, buildDocumentCsv, compareDocumentDates, countDocumentQueueValues, findPotentialDocumentDuplicates, formatDocumentDate, getDocumentQuickViewCounts, matchesDocumentQuickView, matchesDocumentDateRange, paginateItems, uniqueDocumentCategories, formatDocumentFileSize, getDocumentFileExtension, getNextDocumentOffset } from '@/lib/legalos/document-utils';

describe('document quick views', () => {
  it('counts review, final and archived statuses without double-counting', () => {
    const counts = getDocumentQuickViewCounts([
      { status: 'draft', category: 'Drafts', matter_id: 'matter-1' },
      { status: 'RECEIVED', category: null, matter_id: 'matter-2' },
      { status: 'final', category: 'Client documents', matter_id: null },
      { status: 'archived', category: '', matter_id: null },
      { status: 'reviewed', category: 'Evidence', matter_id: null },
    ]);

    expect(counts).toEqual({ all: 5, review: 2, final: 1, archived: 1, uncategorised: 2, noMatter: 3, needsFiling: 4, unfiled: 0, noFile: 0, missingClient: 0, orphanedMatter: 0 });
  });

  it('identifies document records without an available current file version', () => {
    expect(matchesDocumentQuickView('received', 'no-file', 'Evidence', null, null, undefined, null, null)).toBe(true);
    expect(matchesDocumentQuickView('received', 'no-file', 'Evidence', null, null, undefined, null, 'version-1')).toBe(false);
    const counts = getDocumentQuickViewCounts([
      { status: 'received', category: 'Evidence', matter_id: null, current_version_id: null },
      { status: 'final', category: 'Evidence', matter_id: null, current_version_id: 'version-1' },
    ]);
    expect(counts.noFile).toBe(1);
  });

  it('identifies records that have no persistent folder', () => {
    expect(matchesDocumentQuickView('received', 'unfiled', 'Evidence', 'matter-1', undefined, undefined, null)).toBe(true);
    expect(matchesDocumentQuickView('received', 'unfiled', 'Evidence', 'matter-1', undefined, undefined, 'folder-1')).toBe(false);
  });

  it('counts records without a folder independently of category and matter', () => {
    const counts = getDocumentQuickViewCounts([
      { status: 'received', category: 'Evidence', matter_id: null, folder_id: null },
      { status: 'received', category: 'Evidence', matter_id: null, folder_id: 'folder-1' },
    ]);
    expect(counts.unfiled).toBe(1);
  });

  it('treats whitespace and status casing consistently', () => {
    expect(matchesDocumentQuickView(' Draft ', 'review')).toBe(true);
    expect(matchesDocumentQuickView('FINAL', 'final')).toBe(true);
    expect(matchesDocumentQuickView('reviewed', 'review')).toBe(false);
    expect(matchesDocumentQuickView('final', 'uncategorised', null)).toBe(true);
    expect(matchesDocumentQuickView('draft', 'uncategorised', '   ')).toBe(true);
    expect(matchesDocumentQuickView('draft', 'uncategorised', 'Court documents')).toBe(false);
    expect(matchesDocumentQuickView('final', 'no-matter', 'Client documents', null)).toBe(true);
    expect(matchesDocumentQuickView('final', 'no-matter', 'Client documents', 'matter-1')).toBe(false);
    expect(matchesDocumentQuickView('final', 'needs-filing', null, 'matter-1')).toBe(true);
    expect(matchesDocumentQuickView('final', 'needs-filing', 'Client documents', 'matter-1')).toBe(false);
    expect(matchesDocumentQuickView('final', 'needs-filing', 'Client documents', null)).toBe(true);
    expect(matchesDocumentQuickView('final', 'missing-client', 'Evidence', 'matter-1', null)).toBe(true);
    expect(matchesDocumentQuickView('final', 'missing-client', 'Evidence', 'matter-1', 'client-1')).toBe(false);
    expect(matchesDocumentQuickView('final', 'missing-client', 'Evidence', 'matter-1')).toBe(false);
    expect(matchesDocumentQuickView('final', 'missing-client', 'Evidence', null, null)).toBe(false);
  });

  it('distinguishes missing-client matters from orphaned matter references', () => {
    expect(matchesDocumentQuickView('final', 'orphaned-matter', 'Evidence', 'matter-404', null, false)).toBe(true);
    expect(matchesDocumentQuickView('final', 'orphaned-matter', 'Evidence', 'matter-1', null, true)).toBe(false);
    expect(matchesDocumentQuickView('final', 'orphaned-matter', 'Evidence', 'matter-1', null)).toBe(false);
    expect(matchesDocumentQuickView('final', 'missing-client', 'Evidence', 'matter-404', null, false)).toBe(false);
    expect(matchesDocumentQuickView('final', 'missing-client', 'Evidence', 'matter-1', null, true)).toBe(true);
  });

  it('counts orphaned matter references separately from matters without clients', () => {
    const counts = getDocumentQuickViewCounts([
      { status: 'final', category: 'Evidence', matter_id: 'missing-matter', matter_client_id: null, matter_exists: false },
      { status: 'final', category: 'Evidence', matter_id: 'matter-without-client', matter_client_id: null, matter_exists: true },
      { status: 'final', category: 'Evidence', matter_id: 'matter-with-client', matter_client_id: 'client-1', matter_exists: true },
    ]);
    expect(counts.missingClient).toBe(1);
    expect(counts.orphanedMatter).toBe(1);
  });

  it('counts matter documents without a client relationship when that relationship is known', () => {
    const counts = getDocumentQuickViewCounts([
      { status: 'final', category: 'Evidence', matter_id: 'matter-1', matter_client_id: null },
      { status: 'final', category: 'Evidence', matter_id: 'matter-2', matter_client_id: 'client-1' },
    ]);
    expect(counts.missingClient).toBe(1);
  });

  it('deduplicates category labels and excludes standard folders case-insensitively', () => {
    expect(uniqueDocumentCategories(['costs agreement', 'Costs Agreement', 'court_documents', '  '], ['Court Documents']))
      .toEqual(['Costs Agreement']);
  });
});

describe('document filing queue summary', () => {
  it('groups each selected file by its chosen category or status', () => {
    expect(countDocumentQueueValues(['Evidence', 'Correspondence', 'Evidence', '  '])).toEqual([
      { value: 'Correspondence', count: 1 },
      { value: 'Evidence', count: 2 },
      { value: 'Unspecified', count: 1 },
    ]);
  });

  it('returns an empty summary for an empty queue', () => {
    expect(countDocumentQueueValues([])).toEqual([]);
  });
});

describe('document CSV export', () => {
  it('quotes fields and preserves commas, quotes and line breaks', () => {
    const csv = buildDocumentCsv([{
      name: 'Client, "signed" agreement',
      folder: 'Client files',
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
      folder: 'Firm records',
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


describe('document filing manifest export', () => {
  it('exports per-file filing choices and neutralises spreadsheet formulas', () => {
    const csv = buildDocumentFilingManifestCsv([{
      fileName: '=HYPERLINK("https://example.invalid","open")',
      fileSize: 2048,
      lastModified: '2026-12-14T10:00:00.000Z',
      filingScope: 'Matter',
      folder: 'Evidence',
      client: 'Alex Example',
      matter: 'MAT-01 · Sale',
      category: 'Evidence',
      status: 'received',
      description: 'Initial evidence batch',
      tags: 'urgent, signed',
    }]);
    expect(csv).toContain('"\'=HYPERLINK(""https://example.invalid"",""open"")"');
    expect(csv).toContain('"2048"');
    expect(csv).toContain('"MAT-01 · Sale"');
    expect(csv).toContain('"urgent, signed"');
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


describe('document library pagination', () => {
  it('returns the requested page and correct visible range', () => {
    expect(paginateItems([1, 2, 3, 4, 5], 2, 2)).toEqual({
      items: [3, 4], page: 2, pageCount: 3, start: 3, end: 4,
    });
  });

  it('clamps invalid pages and page sizes safely', () => {
    expect(paginateItems([1, 2, 3], 99, 2)).toMatchObject({ items: [3], page: 2, pageCount: 2, start: 3, end: 3 });
    expect(paginateItems([1, 2], 0, 0)).toMatchObject({ items: [1, 2], page: 1, pageCount: 1 });
    expect(paginateItems([], 1, 25)).toMatchObject({ items: [], page: 1, pageCount: 1, start: 0, end: 0 });
  });
});

describe('potential duplicate document review', () => {
  it('matches filename, matter and category without crossing filing locations', () => {
    const docs = [
      { id: '1', name: 'Signed_Agreement.PDF', category: 'Client_documents', matter_id: 'matter-1' },
      { id: '2', name: 'Signed_Agreement.PDF', category: 'Client_documents', matter_id: 'matter-2' },
      { id: '3', name: 'Signed_Agreement.PDF', category: 'Evidence', matter_id: 'matter-1' },
      { id: '4', name: 'Other.pdf', category: 'Client_documents', matter_id: 'matter-1' },
    ];
    expect(findPotentialDocumentDuplicates(docs, {
      name: ' signed_agreement.pdf ', category: 'Client documents', matter_id: 'matter-1',
    }).map(doc => doc.id)).toEqual(['1']);
  });

  it('does not report blank filenames as duplicates', () => {
    expect(findPotentialDocumentDuplicates([{ id: '1', name: '', category: null, matter_id: null }], {
      name: '  ', category: null, matter_id: null,
    })).toEqual([]);
  });
});


describe('document date range filters', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');

  it('includes records inside the selected rolling window', () => {
    expect(matchesDocumentDateRange('2026-12-10T12:00:00Z', '7', now)).toBe(true);
    expect(matchesDocumentDateRange('2026-11-20T12:00:00Z', '30', now)).toBe(true);
    expect(matchesDocumentDateRange('2026-09-20T12:00:00Z', '90', now)).toBe(true);
  });

  it('excludes old, future and invalid dates from bounded windows', () => {
    expect(matchesDocumentDateRange('2026-12-01T12:00:00Z', '7', now)).toBe(false);
    expect(matchesDocumentDateRange('2026-12-14T12:00:00Z', '30', now)).toBe(false);
    expect(matchesDocumentDateRange('not-a-date', '30', now)).toBe(false);
    expect(matchesDocumentDateRange('not-a-date', 'all', now)).toBe(true);
  });
});


describe('local document file metadata', () => {
  it('formats file sizes across common units and handles invalid values', () => {
    expect(formatDocumentFileSize(0)).toBe('0 B');
    expect(formatDocumentFileSize(1024)).toBe('1.00 KB');
    expect(formatDocumentFileSize(1536 * 1024)).toBe('1.50 MB');
    expect(formatDocumentFileSize(-1)).toBe('Size unavailable');
    expect(formatDocumentFileSize(Number.NaN)).toBe('Size unavailable');
  });

  it('extracts a file extension without misclassifying hidden or extensionless names', () => {
    expect(getDocumentFileExtension('brief.final.PDF')).toBe('PDF');
    expect(getDocumentFileExtension('agreement')).toBe('Unknown file type');
    expect(getDocumentFileExtension('.hiddenfile')).toBe('Unknown file type');
    expect(getDocumentFileExtension('report.')).toBe('Unknown file type');
  });
});


describe('Firm document page offsets', () => {
  it('returns the next offset only while more records remain', () => {
    expect(getNextDocumentOffset(0, 100, 250)).toBe(100);
    expect(getNextDocumentOffset(100, 100, 250)).toBe(200);
    expect(getNextDocumentOffset(200, 100, 250)).toBeNull();
    expect(getNextDocumentOffset(0, 100, 0)).toBeNull();
  });

  it('rejects invalid pagination values', () => {
    expect(getNextDocumentOffset(-1, 100, 250)).toBeNull();
    expect(getNextDocumentOffset(0, 0, 250)).toBeNull();
    expect(getNextDocumentOffset(0.5, 100, 250)).toBeNull();
  });
});
