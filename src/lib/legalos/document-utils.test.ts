import { describe, expect, it } from 'vitest';
import { buildDocumentCsv, buildDocumentFilingManifestCsv, formatDocumentUploadFailure } from './document-utils';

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

  it('exports exact stored file sizes in bytes and leaves unknown sizes blank', () => {
    const csv = buildDocumentCsv([
      { name: 'large.pdf', folder: 'Court', category: 'Pleading', status: 'Final', client: 'A Client', matter: 'Matter A', matterReference: 'MAT-01', fileSize: '1048576', createdAt: '2026-12-16', id: 'doc-2' },
      { name: 'legacy.pdf', folder: 'Other', category: 'Other', status: 'Received', client: '', matter: '', matterReference: '', createdAt: '2026-12-16', id: 'doc-3' },
    ]);
    expect(csv).toContain('"Matter reference","File size (bytes)","Date added"');
    expect(csv).toContain('"MAT-01","1048576","2026-12-16"');
    expect(csv).toContain('"legacy.pdf","","","Other"');
  });
});

describe('Document filing manifest', () => {
  it('preserves distinct descriptions and tags for each file in a mixed batch', () => {
    const csv = buildDocumentFilingManifestCsv([
      { fileName: 'subpoena.pdf', fileSize: 1024, lastModified: '', filingScope: 'Matter', folder: 'Court', client: 'Client A', matter: 'Matter A', category: 'Court documents', status: 'received', description: 'Subpoena issued', tags: 'subpoena, court' },
      { fileName: 'bank-records.pdf', fileSize: 2048, lastModified: '', filingScope: 'Matter', folder: 'Evidence', client: 'Client A', matter: 'Matter A', category: 'Evidence', status: 'reviewed', description: 'Bank statements', tags: 'financial, disclosure' },
    ]);
    expect(csv).toContain('"subpoena.pdf","1024","","Matter","Court","Client A","Matter A","Court documents","received","Subpoena issued","subpoena, court"');
    expect(csv).toContain('"bank-records.pdf","2048","","Matter","Evidence","Client A","Matter A","Evidence","reviewed","Bank statements","financial, disclosure"');
  });
});
