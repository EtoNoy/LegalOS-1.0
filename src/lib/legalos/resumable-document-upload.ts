import { supabase } from '@/integrations/supabase/client';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '@/integrations/supabase/client';
import { validateDocumentFileSignature } from './document-file-signature';
import { calculateDocumentSha256 } from './document-checksum';

const RESUMABLE_THRESHOLD = 6 * 1024 * 1024;
const CHUNK_SIZE = 6 * 1024 * 1024;
const RETRY_DELAYS = [0, 3000, 5000, 10000, 20000];
const RESUMABLE_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

type UploadProgress = (uploaded: number, total: number) => void;

class PermanentUploadError extends Error {
  constructor(message: string) { super(message); this.name = 'PermanentUploadError'; }
}

export class ResumableUploadPausedError extends Error {
  constructor(message: string) { super(message); this.name = 'ResumableUploadPausedError'; }
}

function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index] ?? 0);
  return btoa(binary);
}

function storageResumableEndpoint(): string {
  const hostname = new URL(SUPABASE_URL).hostname;
  const projectRef = hostname.split('.')[0];
  if (!projectRef) throw new Error('The secure storage endpoint is not configured.');
  return 'https://' + projectRef + '.storage.supabase.co/storage/v1/upload/resumable';
}

function resumableHeaders(accessToken: string): HeadersInit {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    authorization: 'Bearer ' + accessToken,
    'Tus-Resumable': '1.0.0',
  };
}

export function isExpiredSavedResumableUpload(savedAt: number, now = Date.now()): boolean {
  return !Number.isFinite(savedAt) || !Number.isFinite(now) ||
    savedAt < 0 || savedAt > now + 60_000 ||
    now - savedAt > RESUMABLE_SESSION_TTL_MS;
}

/** Never send the caller's bearer token to a URL outside this project's TUS endpoint. */
export function isTrustedResumableUploadUrl(candidateUrl: string, endpoint: string): boolean {
  try {
    const expected = new URL(endpoint);
    const candidate = new URL(candidateUrl, endpoint);
    const basePath = expected.pathname.replace(/[/]+$/, '');
    const pathPrefix = basePath + '/';
    const pathMatches = candidate.pathname === basePath || candidate.pathname.startsWith(pathPrefix);
    return expected.protocol === 'https:' &&
      candidate.protocol === expected.protocol &&
      candidate.origin === expected.origin &&
      !candidate.username &&
      !candidate.password &&
      !candidate.hash &&
      pathMatches &&
      !/%(?:2e|2f|5c)/i.test(candidate.pathname);
  } catch {
    return false;
  }
}

export function parseSavedResumableUpload(raw: string | null, endpoint: string, now = Date.now()): string | null {
  if (!raw) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return null;
    const record = saved as { url?: unknown; savedAt?: unknown };
    if (
      typeof record.url !== 'string' ||
      typeof record.savedAt !== 'number' ||
      isExpiredSavedResumableUpload(record.savedAt, now) ||
      !isTrustedResumableUploadUrl(record.url, endpoint)
    ) return null;
    return new URL(record.url, endpoint).toString();
  } catch {
    return null;
  }
}

function readSavedUpload(key: string, endpoint: string): string | null {
  try {
    const raw = window.localStorage.getItem(key);
    const saved = parseSavedResumableUpload(raw, endpoint);
    if (raw && !saved) window.localStorage.removeItem(key);
    return saved;
  } catch {
    return null;
  }
}

function saveUpload(key: string, url: string): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ url, savedAt: Date.now() }));
  } catch { /* upload still works for this session */ }
}

function clearSavedUpload(key: string): void {
  try { window.localStorage.removeItem(key); } catch { /* no persistent entry to clear */ }
}

/** Remove legacy v2 sessions, whose keys were not bound to a signed-in user. */
function clearLegacyResumableUploadSessions(): void {
  try {
    const legacyKeys: string[] = [];
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith('legalos:tus:v2:')) legacyKeys.push(key);
    }
    for (const key of legacyKeys) window.localStorage.removeItem(key);
  } catch { /* local persistence is optional */ }
}

async function createUploadUrl(
  endpoint: string,
  file: File,
  storagePath: string,
  contentType: string,
  accessToken: string,
): Promise<string> {
  const metadata = [
    'bucketName ' + base64Utf8('legal-documents'),
    'objectName ' + base64Utf8(storagePath),
    'contentType ' + base64Utf8(contentType),
    'cacheControl ' + base64Utf8('3600'),
  ].join(',');
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: {
      ...resumableHeaders(accessToken),
      'Upload-Length': String(file.size),
      'Upload-Metadata': metadata,
      'x-upsert': 'false',
    },
  });
  if (response.status !== 201) {
    const message = await response.text().catch(() => '');
    throw new Error(message || ('Secure upload could not start (HTTP ' + response.status + ').'));
  }
  const location = response.headers.get('Location');
  if (!location) throw new Error('Secure storage did not return a resumable upload address.');
  const uploadUrl = new URL(location, endpoint).toString();
  if (!isTrustedResumableUploadUrl(uploadUrl, endpoint)) {
    throw new PermanentUploadError('Secure storage returned an unexpected upload address.');
  }
  return uploadUrl;
}

export function parseResumableUploadOffset(header: string | null, fileSize: number): number {
  // TUS Upload-Offset is a required non-negative decimal integer. Number(null)
  // and Number('') both return zero, so validate the wire representation first.
  if (
    !Number.isSafeInteger(fileSize) ||
    fileSize < 0 ||
    header === null ||
    !/^(0|[1-9]\d*)$/.test(header)
  ) {
    throw new PermanentUploadError('Secure storage returned an invalid upload position.');
  }
  const offset = Number(header);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > fileSize) {
    throw new PermanentUploadError('Secure storage returned an invalid upload position.');
  }
  return offset;
}


/** A successful TUS PATCH must acknowledge the entire submitted chunk. */
export function parseResumableUploadChunkOffset(
  header: string | null,
  currentOffset: number,
  chunkEnd: number,
  fileSize: number,
): number {
  if (
    !Number.isSafeInteger(currentOffset) ||
    !Number.isSafeInteger(chunkEnd) ||
    currentOffset < 0 ||
    chunkEnd <= currentOffset ||
    chunkEnd > fileSize
  ) {
    throw new PermanentUploadError('The resumable upload chunk is invalid.');
  }
  const nextOffset = parseResumableUploadOffset(header, fileSize);
  if (nextOffset !== chunkEnd) {
    throw new PermanentUploadError('Secure storage acknowledged an incomplete upload chunk.');
  }
  return nextOffset;
}

async function getUploadOffset(url: string, accessToken: string, fileSize: number): Promise<number | null> {
  const response = await fetch(url, {
    method: 'HEAD',
    redirect: 'error',
    headers: resumableHeaders(accessToken),
  });
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error('The saved upload could not be resumed (HTTP ' + response.status + ').');
  return parseResumableUploadOffset(response.headers.get('Upload-Offset'), fileSize);
}

export function isExpiredResumableUploadStatus(status: number): boolean {
  return status === 404 || status === 410;
}

export function isResumableUploadComplete(offset: number, fileSize: number): boolean {
  return Number.isSafeInteger(offset) &&
    Number.isSafeInteger(fileSize) &&
    offset >= 0 &&
    fileSize >= 0 &&
    offset === fileSize;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, milliseconds));
}

/**
 * Uses ordinary uploads for small files and TUS for larger ones.
 * TUS stores its short-lived upload URL locally so a reselected file can
 * continue from the last confirmed chunk after a temporary connection loss.
 */
export function buildResumableUploadFingerprint(userId: string, storagePath: string, file: Pick<File, 'name' | 'size' | 'lastModified'>, contentSha256: string): string {
  return 'legalos:tus:v3:' + userId + ':' + storagePath + ':' + file.size + ':' + file.lastModified + ':' + file.name + ':' + contentSha256;
}

export async function uploadLegalDocument(
  file: File,
  storagePath: string,
  contentType: string,
  onProgress?: UploadProgress,
): Promise<string> {
  await validateDocumentFileSignature(file, contentType);
  // Bind resumable sessions to the actual file contents, not just its mutable
  // name/size/mtime metadata. Return the same digest for immutable version audit.
  const contentSha256 = await calculateDocumentSha256(file);
  if (file.size <= RESUMABLE_THRESHOLD) {
    const { error } = await supabase.storage.from('legal-documents').upload(
      storagePath,
      file,
      { contentType: contentType, upsert: false },
    );
    if (error) throw new Error(error.message);
    onProgress?.(file.size, file.size);
    return contentSha256;
  }

  const sessionResult = await supabase.auth.getSession();
  if (sessionResult.error) throw new Error(sessionResult.error.message);
  const session = sessionResult.data.session;
  const accessToken = session?.access_token;
  const userId = session?.user.id;
  if (!accessToken || !userId) throw new Error('Your secure session has expired. Sign in again before uploading.');

  const endpoint = storageResumableEndpoint();
  clearLegacyResumableUploadSessions();
  const fingerprint = buildResumableUploadFingerprint(userId, storagePath, file, contentSha256);
  let uploadUrl = readSavedUpload(fingerprint, endpoint);
  let offset = 0;
  let expiredSessionRecreated = false;

  if (uploadUrl) {
    const savedOffset = await getUploadOffset(uploadUrl, accessToken, file.size);
    if (savedOffset === null) {
      clearSavedUpload(fingerprint);
      uploadUrl = null;
    } else {
      offset = savedOffset;
      if (offset > file.size) throw new Error('The saved upload does not match this file.');
    }
  }

  if (!uploadUrl) {
    uploadUrl = await createUploadUrl(endpoint, file, storagePath, contentType, accessToken);
    saveUpload(fingerprint, uploadUrl);
  }
  onProgress?.(offset, file.size);

  while (offset < file.size) {
    let confirmed = false;
    let lastError: unknown;

    for (let attempt = 0; attempt < RETRY_DELAYS.length; attempt += 1) {
      const retryDelay = RETRY_DELAYS[attempt] ?? 0;
      if (retryDelay > 0) await wait(retryDelay);
      try {
        // Recalculate after every retry because recovery may move the offset
        // forward or restart a newly-created session at byte zero.
        const end = Math.min(offset + CHUNK_SIZE, file.size);
        const response = await fetch(uploadUrl, {
          method: 'PATCH',
          redirect: 'error',
          headers: {
            ...resumableHeaders(accessToken),
            'Content-Type': 'application/offset+octet-stream',
            'Upload-Offset': String(offset),
          },
          body: file.slice(offset, end),
        });

        if (response.status === 204) {
          const nextOffset = parseResumableUploadChunkOffset(
            response.headers.get('Upload-Offset'),
            offset,
            end,
            file.size,
          );
          offset = nextOffset;
          saveUpload(fingerprint, uploadUrl);
          onProgress?.(offset, file.size);
          confirmed = true;
          break;
        }

        if (isExpiredResumableUploadStatus(response.status)) {
          clearSavedUpload(fingerprint);
          if (expiredSessionRecreated) {
            throw new PermanentUploadError('The replacement resumable upload also expired. Start the upload again.');
          }
          // A session can expire after the preceding HEAD check. Create one fresh
          // session and restart from byte zero; never append to an unknown offset.
          uploadUrl = await createUploadUrl(endpoint, file, storagePath, contentType, accessToken);
          saveUpload(fingerprint, uploadUrl);
          offset = 0;
          expiredSessionRecreated = true;
          onProgress?.(0, file.size);
          lastError = new Error('The previous resumable session expired; a fresh session was started.');
          continue;
        }

        if (response.status === 409 || response.status >= 500 || response.status === 429) {
          const currentOffset = await getUploadOffset(uploadUrl, accessToken, file.size);
          if (currentOffset === null) {
            clearSavedUpload(fingerprint);
            throw new Error('The resumable upload expired. Start the upload again.');
          }
          offset = currentOffset;
          onProgress?.(offset, file.size);
          // A prior PATCH may have committed even though this retry received a
          // conflict. A HEAD at fileSize proves completion; do not send an empty PATCH.
          if (isResumableUploadComplete(offset, file.size)) {
            confirmed = true;
            break;
          }
          lastError = new Error('Temporary storage response (HTTP ' + response.status + ').');
          continue;
        }

        const message = await response.text().catch(() => '');
        throw new PermanentUploadError(message || ('Secure upload failed (HTTP ' + response.status + ').'));
      } catch (uploadError) {
        lastError = uploadError;
        if (uploadError instanceof PermanentUploadError) throw uploadError;
        if (attempt === RETRY_DELAYS.length - 1) break;
        try {
          const resumedOffset = await getUploadOffset(uploadUrl, accessToken, file.size);
          if (resumedOffset === null) {
            clearSavedUpload(fingerprint);
            throw new Error('The resumable upload expired. Start the upload again.');
          }
          offset = resumedOffset;
          onProgress?.(offset, file.size);
          // The original PATCH may have completed before its response was lost.
          if (isResumableUploadComplete(offset, file.size)) {
            confirmed = true;
            break;
          }
        } catch (resumeError) {
          lastError = resumeError;
        }
      }
    }

    if (!confirmed && offset < file.size) {
      const reason = lastError instanceof Error ? lastError.message : 'The connection could not be restored.';
      throw new ResumableUploadPausedError('Large-file upload paused at ' + Math.round((offset / file.size) * 100) + '%. ' + reason + ' Try the same file again to resume.');
    }
  }

  clearSavedUpload(fingerprint);
  return contentSha256;
}
