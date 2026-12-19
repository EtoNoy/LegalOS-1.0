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
function containsAscii(bytes: Uint8Array, value: string): boolean {
  const text = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  return text.includes(value);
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
      valid = startsWithBytes(header, [0x52, 0x49, 0x46, 0x46]) && containsAscii(header.slice(8), 'WEBP');
      break;
    case 'doc':
    case 'xls':
    case 'ppt':
      valid = startsWithBytes(header, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
      break;
    case 'docx':
    case 'xlsx':
    case 'pptx': {
      const tail = await readFileBytes(file, Math.max(0, file.size - 65557), file.size);
      const entry = extension === 'docx' ? 'word/document.xml' : extension === 'xlsx' ? 'xl/workbook.xml' : 'ppt/presentation.xml';
      valid = startsWithBytes(header, [0x50, 0x4b, 0x03, 0x04])
        && containsAscii(tail, '[Content_Types].xml') && containsAscii(tail, entry);
      break;
    }
    case 'rtf':
      valid = containsAscii(header, '{\\rtf');
      break;
    case 'txt':
    case 'csv':
    case 'eml':
      try {
        valid = !header.includes(0);
        if (valid) new TextDecoder('utf-8', { fatal: true }).decode(header, { stream: true });
      } catch { valid = false; }
      break;
  }
  if (!valid) {
    throw new Error('The file contents do not match the .' + extension + ' format. Check that you selected the correct file.');
  }
}
