import { describe, expect, it } from 'vitest';
import { validateDocumentFileSignature } from './document-file-signature';
const file = (name: string, bytes: number[], type: string) => new File([new Uint8Array(bytes)], name, { type });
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
