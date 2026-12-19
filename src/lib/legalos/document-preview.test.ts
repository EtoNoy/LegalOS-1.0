import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readDocumentPreview } from './document-preview';

const fetchFile = vi.fn();
const signal = new AbortController().signal;
const ticket = { name: 'brief.pdf', signedUrl: 'https://storage.example.invalid/brief', mimeType: 'application/pdf', fileSize: null, contentSha256: null };
beforeEach(() => {
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('fetch', fetchFile);
});
afterEach(() => { vi.unstubAllGlobals(); fetchFile.mockReset(); });

it.each([
  ['application/pdf', '%PDF-1.7'],
  ['image/gif', 'GIF89a'],
  ['image/webp', 'RIFF0000WEBP'],
  ['image/jpeg', new Uint8Array([255,216,255])],
  ['image/png', new Uint8Array([137,80,78,71,13,10,26,10])],
] as const)('pins the MIME type after checking the file header for %s', async (mimeType, body) => {
  fetchFile.mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'text/html' } }));
  const preview = await readDocumentPreview({ ...ticket, mimeType }, signal);
  expect(preview.type).toBe(mimeType);
});

it('does not fetch active content or render unexpected bytes', async () => {
  for (const mimeType of [null, 'image/svg+xml', 'text/html', 'constructor']) {
    await expect(readDocumentPreview({ ...ticket, mimeType }, signal)).rejects.toThrow('Unsupported');
  }
  expect(fetchFile).not.toHaveBeenCalled();
  for (const [mimeType, body] of [['application/pdf','<html>'], ['image/gif','GIF8zz'], ['image/webp','RIFF0000WAVE']] as const) {
    fetchFile.mockResolvedValue(new Response(body));
    await expect(readDocumentPreview({ ...ticket, mimeType }, signal)).rejects.toThrow('header');
  }
});

it('blocks size and fingerprint changes even for recognised headers', async () => {
  fetchFile.mockImplementation(() => new Response('%PDF-1.7'));
  await expect(readDocumentPreview({ ...ticket, fileSize: 6 }, signal)).rejects.toThrow('size');
  await expect(readDocumentPreview({ ...ticket, contentSha256: '0'.repeat(64) }, signal)).rejects.toThrow('fingerprint');
});
