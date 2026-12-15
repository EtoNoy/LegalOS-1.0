import { describe, expect, it } from 'vitest';
import { parseDocumentTags } from './document-utils';

describe('Document tags', () => {
  it('trims tags and removes case-insensitive duplicates', () => {
    expect(parseDocumentTags(' urgent, Signed, urgent , court filing ')).toEqual(['urgent', 'Signed', 'court filing']);
  });
  it('ignores empty and overlong tags', () => {
    expect(parseDocumentTags(' , ' + 'x'.repeat(41) + ', valid')).toEqual(['valid']);
  });
  it('limits tags to twenty entries', () => {
    expect(parseDocumentTags(Array.from({length: 25}, (_, i) => 'tag' + i).join(',')).length).toBe(20);
  });
});
