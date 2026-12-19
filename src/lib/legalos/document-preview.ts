import { readDocumentDownload } from './document-download';

type PreviewTicket = Parameters<typeof readDocumentDownload>[0] & { mimeType: string | null };
const signatures: Record<string, readonly number[]> = {
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d],
  'image/png': [137, 80, 78, 71, 13, 10, 26, 10],
  'image/jpeg': [255, 216, 255],
  'image/gif': [71, 73, 70, 56],
  'image/webp': [82, 73, 70, 70],
};

// Reuse download size and digest checks. Never infer an active content type
// from the filename or trust a response Content-Type supplied by an uploader.
export async function readDocumentPreview(ticket: PreviewTicket, signal: AbortSignal) {
  const mime = ticket.mimeType;
  if (!mime || !Object.hasOwn(signatures, mime)) throw new Error('Unsupported preview type.');
  const blob = await readDocumentDownload(ticket, signal);
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  signal.throwIfAborted();
  const matches = signatures[mime]?.every((byte, i) => header[i] === byte);
  if (!matches ||
      (mime === 'image/webp' && String.fromCharCode(...header.slice(8)) !== 'WEBP') ||
      (mime === 'image/gif' && !['7a', '9a'].includes(String.fromCharCode(...header.slice(4, 6))))) {
    throw new Error('The file header differs from its recorded type.');
  }
  return blob.slice(0, blob.size, mime);
}
