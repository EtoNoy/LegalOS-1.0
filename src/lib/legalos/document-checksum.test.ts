import { describe, expect, it } from 'vitest';
import { calculateDocumentSha256 } from './document-checksum';

describe('calculateDocumentSha256', () => {
  it('returns the standard SHA-256 digest for known content', async () => {
    const file = new File(['abc'], 'abc.txt', { type: 'text/plain' });
    await expect(calculateDocumentSha256(file)).resolves.toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
