import { describe, expect, it } from 'vitest';
import { calculateDocumentSha256 } from './document-checksum';

describe('calculateDocumentSha256', () => {
  it('returns the standard SHA-256 digest for known content', async () => {
    // Bun's File shim in the CI runner does not implement Blob.arrayBuffer().
    // Model the browser File contract explicitly so the test exercises the digest.
    const bytes = new TextEncoder().encode('abc');
    const file = {
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as File;

    await expect(calculateDocumentSha256(file)).resolves.toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
