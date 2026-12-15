import { describe, expect, it } from 'vitest';
import { buildDocumentCsv, formatDocumentUploadFailure } from './document-utils';

describe('Document upload batch recovery messages', () => {
  it('reports completed uploads and confirms failed and pending files remain queued', () => {
    expect(formatDocumentUploadFailure('brief.pdf', 2, 5, 'Storage unavailable')).toBe(
      '2 of 5 files uploaded successfully. brief.pdf failed: Storage unavailable The failed file and any remaining files are still in the filing queue; review the error and retry them.',
    );
  });
  it('does not imply success when the first file fails', () => {
    expect(formatDocumentUploadFailure('brief.pdf', 0, 3, 'Permission denied')).toContain('No files in this batch were uploaded successfully.');
  });
  it('clamps invalid progress values to the batch size', () => {
    expect(formatDocumentUploadFailure('brief.pdf', 8, 3, 'Failed')).toContain('3 of 3 files uploaded successfully.');
  });
});

describe('Document register export', () => {
  it('includes description and tags as separate columns', () => {
    const csv = buildDocumentCsv([{ name: 'brief.pdf', description: 'Defence submissions', tags: 'court, final', folder: 'Court', category: 'Pleading', status: 'Final', client: 'A Client', matter: 'Matter A', matterReference: 'MAT-01', createdAt: '2026-12-16', id: 'doc-1' }]);
    expect(csv).toContain('"Document","Description","Tags"');
    expect(csv).toContain('"brief.pdf","Defence submissions","court, final"');
  });
});
