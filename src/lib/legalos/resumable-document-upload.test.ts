import { describe, expect, it } from 'vitest';
import { isExpiredResumableUploadStatus } from './resumable-document-upload';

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
