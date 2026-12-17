import { describe, expect, it } from 'vitest';
import { buildResumableUploadFingerprint, isExpiredResumableUploadStatus } from './resumable-document-upload';

describe('isExpiredResumableUploadStatus', () => {
  it('recognises missing and expired TUS sessions', () => {
    expect(isExpiredResumableUploadStatus(404)).toBe(true);
    expect(isExpiredResumableUploadStatus(410)).toBe(true);
  });

  it('does not classify retryable or validation responses as expired sessions', () => {
    for (const status of [400, 401, 403, 409, 422, 429, 500, 503]) {
      expect(isExpiredResumableUploadStatus(status)).toBe(false);
    }
  });
});

describe('resumable document upload identity', () => {
  const file = { name: 'evidence.pdf', size: 12_000_000, lastModified: 1_765_000_000 };

  it('binds a saved upload session to the actual content digest', () => {
    const first = buildResumableUploadFingerprint('firm/doc/version-a', file, 'a'.repeat(64));
    const changedContent = buildResumableUploadFingerprint('firm/doc/version-a', file, 'b'.repeat(64));
    expect(first).not.toBe(changedContent);
  });

  it('keeps different document versions in separate resumable sessions', () => {
    const digest = 'c'.repeat(64);
    expect(buildResumableUploadFingerprint('firm/doc/version-a', file, digest))
      .not.toBe(buildResumableUploadFingerprint('firm/doc/version-b', file, digest));
  });

  it('uses a new fingerprint namespace so old metadata-only sessions cannot resume', () => {
    expect(buildResumableUploadFingerprint('path', file, 'd'.repeat(64))).toContain('legalos:tus:v2:');
  });
});
