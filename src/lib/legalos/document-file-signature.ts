const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  rtf: 'application/rtf', txt: 'text/plain', csv: 'text/csv', eml: 'message/rfc822',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  tif: 'image/tiff', tiff: 'image/tiff', webp: 'image/webp',
};

function extensionOf(filename: string): string {
  const name = filename.trim().normalize('NFKC');
  const dot = name.lastIndexOf('.');
  if (name.length > 255 || dot <= 0 || !name.slice(0, dot).replaceAll('.', '').trim()) return '';
  return name.slice(dot + 1).toLowerCase();
}

export function documentMimeType(filename: string) {
  const extension = extensionOf(filename);
  return Object.hasOwn(MIME_BY_EXTENSION, extension) ? MIME_BY_EXTENSION[extension] : undefined;
}

/** Catch invalid selections before reserving a new version or a filing record. */
export async function validateNewUpload(file: File) {
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > 52428800) {
    throw new Error('Select a nonempty file up to 50 MiB.');
  }
  const mime = documentMimeType(file.name);
  if (!mime) throw new Error('Choose a filename with a supported file extension.');
  await validateDocumentFileSignature(file, mime);
}

function startsWithBytes(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}
async function readFileBytes(file: File, start = 0, end = Math.min(file.size, 8192)): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}
async function validText(file: File): Promise<boolean> {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunk = 256 * 1024;
  for (let start = 0; start < file.size; start += chunk) {
    const end = Math.min(file.size, start + chunk);
    const bytes = await readFileBytes(file, start, end);
    if (bytes.length !== end - start || bytes.includes(0)) return false;
    try {
      decoder.decode(bytes, { stream: end < file.size });
    } catch {
      return false;
    }
  }
  return file.size > 0;
}

// Read the ZIP directory without inflating arbitrary document contents.
// A large package can have a directory larger than the end-record search window.
async function officePackage(file: File, entry: string): Promise<boolean> {
  const tail = await readFileBytes(file, Math.max(0, file.size - 65557), file.size);
  const footer = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let pos = tail.length - 22;
  for (; pos >= 0; pos--) {
    if (footer.getUint32(pos, true) === 0x06054b50 &&
        pos + 22 + footer.getUint16(pos + 20, true) === tail.length) break;
  }
  if (pos < 0 || footer.getUint32(pos + 4, true) !== 0) return false;
  const count = footer.getUint16(pos + 10, true);
  const size = footer.getUint32(pos + 12, true);
  const offset = footer.getUint32(pos + 16, true);
  if (count !== footer.getUint16(pos + 8, true) || count < 2 || count === 65535 ||
      size > 8 * 1024 * 1024 || offset + size !== file.size - tail.length + pos) return false;
  const directory = await readFileBytes(file, offset, offset + size);
  const view = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  const required = new Set(['[Content_Types].xml', entry]);
  const decoder = new TextDecoder();
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > directory.length || view.getUint32(cursor, true) !== 0x02014b50) return false;
    const length = view.getUint16(cursor + 28, true);
    const next = cursor + 46 + length + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
    if (next > directory.length || view.getUint16(cursor + 8, true) & 1) return false;
    const name = decoder.decode(directory.subarray(cursor + 46, cursor + 46 + length));
    if (name === entry || name === '[Content_Types].xml') {
      if (!required.delete(name)) return false;
      const start = view.getUint32(cursor + 42, true);
      if (start + 30 + length > offset) return false;
      const local = await readFileBytes(file, start, start + 30 + length);
      const header = new DataView(local.buffer, local.byteOffset, local.byteLength);
      if (local.length !== 30 + length || header.getUint32(0, true) !== 0x04034b50 ||
          header.getUint16(26, true) !== length || decoder.decode(local.subarray(30)) !== name ||
          start + 30 + length + header.getUint16(28, true) + view.getUint32(cursor + 20, true) > offset) return false;
    }
    cursor = next;
  }
  return cursor === size && required.size === 0;
}

/** Content-signature validation is a format check, not malware scanning. */
export async function validateDocumentFileSignature(file: File, expectedMimeType: string): Promise<void> {
  const extension = extensionOf(file.name);
  if (!Object.hasOwn(MIME_BY_EXTENSION, extension) || MIME_BY_EXTENSION[extension] !== expectedMimeType) {
    throw new Error('This file extension is not supported for secure document storage.');
  }
  const header = await readFileBytes(file);
  let valid = false;
  switch (extension) {
    case 'pdf':
      valid = startsWithBytes(header, [0x25, 0x50, 0x44, 0x46, 0x2d]);
      break;
    case 'jpg':
    case 'jpeg':
      valid = startsWithBytes(header, [0xff, 0xd8, 0xff]);
      break;
    case 'png':
      valid = startsWithBytes(header, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      break;
    case 'tif':
    case 'tiff':
      valid = startsWithBytes(header, [0x49, 0x49, 0x2a, 0x00]) || startsWithBytes(header, [0x4d, 0x4d, 0x00, 0x2a]);
      break;
    case 'webp':
      valid = startsWithBytes(header, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(header.subarray(8), [0x57, 0x45, 0x42, 0x50]);
      break;
    case 'doc':
    case 'xls':
    case 'ppt':
      valid = startsWithBytes(header, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
      break;
    case 'docx':
    case 'xlsx':
    case 'pptx': {
      const entry = extension === 'docx' ? 'word/document.xml' : extension === 'xlsx' ? 'xl/workbook.xml' : 'ppt/presentation.xml';
      valid = startsWithBytes(header, [0x50, 0x4b, 0x03, 0x04])
        && await officePackage(file, entry);
      break;
    }
    case 'rtf':
      valid = startsWithBytes(header, [0x7b, 0x5c, 0x72, 0x74, 0x66]);
      break;
    case 'txt':
    case 'csv':
    case 'eml':
      valid = await validText(file);
      break;
  }
  if (!valid) {
    throw new Error('The file contents do not match the .' + extension + ' format. Check that you selected the correct file.');
  }
}
