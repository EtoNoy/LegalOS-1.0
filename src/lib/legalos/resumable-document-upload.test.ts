import { describe, expect, it } from 'vitest';
import {
  buildResumableUploadFingerprint,
  isExpiredResumableUploadStatus,
  isExpiredSavedResumableUpload,
  isTrustedResumableUploadUrl,
  parseSavedResumableUpload,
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
