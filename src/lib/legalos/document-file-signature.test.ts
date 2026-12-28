import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { documentMimeType, validateNewUpload, validateDocumentFileSignature } from './document-file-signature';

// Bun's DOM File shim does not consistently expose Blob.arrayBuffer(). Keep
// the fixture explicit so these tests exercise our parser, not the test DOM.
const file = (name: string, bytes: number[], type: string) => ({
  name,
  size: bytes.length,
  lastModified: 1,
  type,
  slice: (start = 0, end = bytes.length) => {
    const selected = Uint8Array.from(bytes.slice(start, end));
    return { arrayBuffer: async () => selected.buffer };
  },
}) as unknown as File;

describe('validateDocumentFileSignature', () => {
  it('accepts a PDF with a PDF signature', async () => {
    await expect(validateDocumentFileSignature(file('brief.pdf', [0x25,0x50,0x44,0x46,0x2d,0x31], 'application/pdf'), 'application/pdf')).resolves.toBeUndefined();
  });
  it('rejects unrelated bytes renamed as PDF', async () => {
    await expect(validateDocumentFileSignature(file('brief.pdf', [0x4d,0x5a,0x90,0x00], 'application/pdf'), 'application/pdf')).rejects.toThrow('file contents do not match');
  });
  it('rejects extension and MIME mismatches', async () => {
    await expect(validateDocumentFileSignature(file('scan.png', [0x89,0x50,0x4e,0x47], 'application/pdf'), 'application/pdf')).rejects.toThrow('extension is not supported');
  });
  it('accepts JPEG signatures', async () => {
    await expect(validateDocumentFileSignature(file('scan.jpg', [0xff,0xd8,0xff,0xe0], 'image/jpeg'), 'image/jpeg')).resolves.toBeUndefined();
  });
  it('rejects binary content presented as text', async () => {
    await expect(validateDocumentFileSignature(file('notes.txt', [0x00,0xff,0x00], 'text/plain'), 'text/plain')).rejects.toThrow('file contents do not match');
  });
});

describe('document reservation preflight', () => {
  it.each(['letter', 'pdf', 'letter.', '.pdf', '..pdf', '   .pdf', 'a.constructor', 'a.__proto__'])('rejects %s', async name => {
    expect(documentMimeType(name)).toBeUndefined();
    await expect(validateNewUpload(file(name, [1], 'text/plain'))).rejects.toThrow('extension');
  });
  it('normalises valid multipart extensions and validates the bytes', async () => {
    expect(documentMimeType('Letter.final.PDF')).toBe('application/pdf');
    await expect(validateNewUpload(file('Letter.final.PDF', [37,80,68,70,45], ''))).resolves.toBeUndefined();
    await expect(validateNewUpload(file('Letter.final.PDF', [1,2,3], 'application/pdf'))).rejects.toThrow('contents');
  });
  it('rejects empty and oversized files before any read', async () => {
    for (const size of [0, -1, 52428801]) {
      await expect(validateNewUpload({ name: 'Note.txt', size } as File)).rejects.toThrow('50 MiB');
    }
  });
});

describe('whole-file upload preflight', () => {
  it.each(['txt', 'csv', 'eml'])('checks beyond the first block of .%s', async ext => {
    const bytes = new Array(270000).fill(65);
    for (const suffix of [[0], [0xe2, 0x82], [0xff]]) {
      await expect(validateNewUpload(file('case.' + ext, bytes.concat(suffix), ''))).rejects.toThrow('contents');
    }
    bytes.splice(262143, 0, 0xe2, 0x82, 0xac);
    await expect(validateNewUpload(file('case.' + ext, bytes, ''))).resolves.toBeUndefined();
  });

  it.each([['docx', 'word/document.xml'], ['xlsx', 'xl/workbook.xml'], ['pptx', 'ppt/presentation.xml']])(
    'checks the .%s package directory and local entry names', async (ext, entry) => {
      const data = strToU8('<test/>');
      const bytes = zipSync({ '[Content_Types].xml': data, [entry]: data });
      const check = (value: Uint8Array) => validateNewUpload(file('case.' + ext, [...value], ''));
      await expect(check(bytes)).resolves.toBeUndefined();
      await expect(check(bytes.slice(0, -1))).rejects.toThrow('contents');
      await expect(check(zipSync({ 'notes.txt': strToU8('[Content_Types].xml ' + entry) }))).rejects.toThrow('contents');
      bytes[30] = bytes[30]! ^ 1;
      await expect(check(bytes)).rejects.toThrow('contents');
    });

  it('finds required entries before the final 64 KiB', async () => {
    const data = strToU8('<test/>');
    const extras = Object.fromEntries(Array.from({ length: 1200 }, (_, n) => ['word/media/image' + n + '.jpg', data]));
    const bytes = zipSync({ '[Content_Types].xml': data, 'word/document.xml': data, ...extras }, { level: 0 });
    await expect(validateNewUpload(file('bundle.docx', [...bytes], ''))).resolves.toBeUndefined();
  });

  it('requires signatures at the correct offset', async () => {
    for (const [name, text] of [['wrong.webp', 'RIFF1234moreWEBP'], ['wrong.rtf', 'junk{\\rtf1']] as const) {
      await expect(validateNewUpload(file(name, [...strToU8(text)], ''))).rejects.toThrow('contents');
    }
  });
});
