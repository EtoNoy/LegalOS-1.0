import { supabase } from '@/integrations/supabase/client';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '@/integrations/supabase/client';
import { validateDocumentFileSignature } from './document-file-signature';
import { calculateDocumentSha256 } from './document-checksum';

const RESUMABLE_THRESHOLD = 6 * 1024 * 1024;
const CHUNK_SIZE = 6 * 1024 * 1024;
const RETRY_DELAYS = [0, 3000, 5000, 10000, 20000];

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

function readSavedUpload(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function saveUpload(key: string, url: string): void {
  try { window.localStorage.setItem(key, url); } catch { /* upload still works for this session */ }
}

function clearSavedUpload(key: string): void {
  try { window.localStorage.removeItem(key); } catch { /* no persistent entry to clear */ }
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
  return new URL(location, endpoint).toString();
}

async function getUploadOffset(url: string, accessToken: string): Promise<number | null> {
  const response = await fetch(url, {
    method: 'HEAD',
    headers: resumableHeaders(accessToken),
  });
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error('The saved upload could not be resumed (HTTP ' + response.status + ').');
  const offset = Number(response.headers.get('Upload-Offset'));
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new PermanentUploadError('Secure storage returned an invalid upload position.');
  }
  return offset;
}

export function isExpiredResumableUploadStatus(status: number): boolean {
  return status === 404 || status === 410;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, milliseconds));
}

/**
 * Uses ordinary uploads for small files and TUS for larger ones.
 * TUS stores its short-lived upload URL locally so a reselected file can
 * continue from the last confirmed chunk after a temporary connection loss.
 */
export function buildResumableUploadFingerprint(storagePath: string, file: Pick<File, 'name' | 'size' | 'lastModified'>, contentSha256: string): string {
  return 'legalos:tus:v2:' + storagePath + ':' + file.size + ':' + file.lastModified + ':' + file.name + ':' + contentSha256;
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
  const accessToken = sessionResult.data.session?.access_token;
  if (!accessToken) throw new Error('Your secure session has expired. Sign in again before uploading.');

  const endpoint = storageResumableEndpoint();
  const fingerprint = buildResumableUploadFingerprint(storagePath, file, contentSha256);
  let uploadUrl = readSavedUpload(fingerprint);
  let offset = 0;
  let expiredSessionRecreated = false;

  if (uploadUrl) {
    const savedOffset = await getUploadOffset(uploadUrl, accessToken);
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
          headers: {
            ...resumableHeaders(accessToken),
            'Content-Type': 'application/offset+octet-stream',
            'Upload-Offset': String(offset),
          },
          body: file.slice(offset, end),
        });

        if (response.status === 204) {
          const nextOffset = Number(response.headers.get('Upload-Offset'));
          if (!Number.isSafeInteger(nextOffset) || nextOffset <= offset || nextOffset > file.size) {
            throw new Error('Secure storage returned an invalid upload position.');
          }
          offset = nextOffset;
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
          const currentOffset = await getUploadOffset(uploadUrl, accessToken);
          if (currentOffset === null) {
            clearSavedUpload(fingerprint);
            throw new Error('The resumable upload expired. Start the upload again.');
          }
          offset = currentOffset;
          onProgress?.(offset, file.size);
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
          const resumedOffset = await getUploadOffset(uploadUrl, accessToken);
          if (resumedOffset === null) {
            clearSavedUpload(fingerprint);
            throw new Error('The resumable upload expired. Start the upload again.');
          }
          offset = resumedOffset;
          onProgress?.(offset, file.size);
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
