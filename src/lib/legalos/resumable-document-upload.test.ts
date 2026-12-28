import { describe, expect, it } from 'vitest';
import {
  buildResumableUploadFingerprint,
  isExpiredResumableUploadStatus,
  isExpiredSavedResumableUpload,
  isTrustedResumableUploadUrl,
  parseSavedResumableUpload,
  parseResumableUploadOffset,
  parseResumableUploadChunkOffset,
  isResumableUploadComplete,
} from './resumable-document-upload';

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
    const first = buildResumableUploadFingerprint('user-a', 'firm/doc/version-a', file, 'a'.repeat(64));
    const changedContent = buildResumableUploadFingerprint('user-a', 'firm/doc/version-a', file, 'b'.repeat(64));
    expect(first).not.toBe(changedContent);
  });

  it('keeps different document versions in separate resumable sessions', () => {
    const digest = 'c'.repeat(64);
    expect(buildResumableUploadFingerprint('user-a', 'firm/doc/version-a', file, digest))
      .not.toBe(buildResumableUploadFingerprint('user-a', 'firm/doc/version-b', file, digest));
  });

  it('isolates resumable sessions between signed-in users', () => {
    const digest = 'e'.repeat(64);
    expect(buildResumableUploadFingerprint('user-a', 'firm/doc/version-a', file, digest))
      .not.toBe(buildResumableUploadFingerprint('user-b', 'firm/doc/version-a', file, digest));
  });

  it('uses a new fingerprint namespace so old unbound sessions cannot resume', () => {
    expect(buildResumableUploadFingerprint('user-a', 'path', file, 'd'.repeat(64))).toContain('legalos:tus:v3:');
  });
});


describe('TUS upload recovery completion', () => {
  it('recognises a recovered complete upload without treating partial offsets as complete', () => {
    expect(isResumableUploadComplete(100, 100)).toBe(true);
    expect(isResumableUploadComplete(99, 100)).toBe(false);
    expect(isResumableUploadComplete(0, 100)).toBe(false);
    expect(isResumableUploadComplete(101, 100)).toBe(false);
    expect(isResumableUploadComplete(Number.NaN, 100)).toBe(false);
  });
});

describe('TUS upload offset validation', () => {
  it('accepts valid decimal offsets including zero and the exact file size', () => {
    expect(parseResumableUploadOffset('0', 100)).toBe(0);
    expect(parseResumableUploadOffset('42', 100)).toBe(42);
    expect(parseResumableUploadOffset('100', 100)).toBe(100);
  });

  it('rejects missing, empty, malformed, unsafe and out-of-range offsets', () => {
    for (const header of [null, '', ' 0', '+1', '-1', '1.0', '1e2', '01', 'NaN', 'Infinity', '9007199254740992']) {
      expect(() => parseResumableUploadOffset(header, 100)).toThrow();
    }
    expect(() => parseResumableUploadOffset('101', 100)).toThrow();
    expect(() => parseResumableUploadOffset('0', Number.NaN)).toThrow();
  });

  it('requires a successful PATCH to acknowledge exactly the submitted chunk', () => {
    expect(parseResumableUploadChunkOffset('60', 0, 60, 100)).toBe(60);
    expect(parseResumableUploadChunkOffset('100', 60, 100, 100)).toBe(100);
    for (const acknowledged of ['0', '59', '61', '100']) {
      expect(() => parseResumableUploadChunkOffset(acknowledged, 0, 60, 100)).toThrow();
    }
    expect(() => parseResumableUploadChunkOffset('60', 60, 60, 100)).toThrow();
    expect(() => parseResumableUploadChunkOffset('101', 60, 101, 100)).toThrow();
  });
});

describe('resumable upload session persistence', () => {
  const endpoint = 'https://project-ref.storage.supabase.co/storage/v1/upload/resumable';
  const uploadUrl = endpoint + '/session-123?token=opaque';
  const now = 2_000_000_000_000;

  it('expires saved sessions after 24 hours and rejects invalid timestamps', () => {
    expect(isExpiredSavedResumableUpload(now - 60_000, now)).toBe(false);
    expect(isExpiredSavedResumableUpload(now - 24 * 60 * 60 * 1000 - 1, now)).toBe(true);
    expect(isExpiredSavedResumableUpload(now + 60_001, now)).toBe(true);
    expect(isExpiredSavedResumableUpload(Number.NaN, now)).toBe(true);
  });

  it('accepts only HTTPS URLs on the configured storage origin and TUS path', () => {
    expect(isTrustedResumableUploadUrl(uploadUrl, endpoint)).toBe(true);
    const endpointWithTrailingSlash = endpoint + '/';
    expect(isTrustedResumableUploadUrl(endpointWithTrailingSlash + 'session-123?token=opaque', endpointWithTrailingSlash)).toBe(true);
    expect(isTrustedResumableUploadUrl(uploadUrl.replace('project-ref.storage.supabase.co', 'attacker.example'), endpoint)).toBe(false);
    expect(isTrustedResumableUploadUrl(uploadUrl.replace('https:', 'http:'), endpoint)).toBe(false);
    expect(isTrustedResumableUploadUrl('https://project-ref.storage.supabase.co/storage/v1/other/session', endpoint)).toBe(false);
    expect(isTrustedResumableUploadUrl('https://user@project-ref.storage.supabase.co/storage/v1/upload/resumable/session', endpoint)).toBe(false);
    expect(isTrustedResumableUploadUrl(endpoint + '/%2e%2e/other', endpoint)).toBe(false);
  });

  it('parses only fresh, trusted saved-session records', () => {
    expect(parseSavedResumableUpload(JSON.stringify({ url: uploadUrl, savedAt: now - 1000 }), endpoint, now)).toBe(uploadUrl);
    expect(parseSavedResumableUpload(JSON.stringify({ url: uploadUrl, savedAt: now - 25 * 60 * 60 * 1000 }), endpoint, now)).toBeNull();
    expect(parseSavedResumableUpload(JSON.stringify({ url: uploadUrl.replace('project-ref.storage.supabase.co', 'attacker.example'), savedAt: now }), endpoint, now)).toBeNull();
    expect(parseSavedResumableUpload('not-json', endpoint, now)).toBeNull();
    expect(parseSavedResumableUpload(uploadUrl, endpoint, now)).toBeNull();
  });
});
