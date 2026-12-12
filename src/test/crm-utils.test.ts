import { describe, expect, it } from 'vitest';

import { normalizePhoneForDuplicateCheck } from '@/lib/legalos/crm-utils';

describe('phone duplicate matching', () => {
  it('matches Australian national and international mobile formats', () => {
    expect(normalizePhoneForDuplicateCheck('0412 345 678')).toBe('61412345678');
    expect(normalizePhoneForDuplicateCheck('+61 412 345 678')).toBe('61412345678');
    expect(normalizePhoneForDuplicateCheck('0061 412 345 678')).toBe('61412345678');
  });

  it('normalizes Australian landlines with optional trunk zero', () => {
    expect(normalizePhoneForDuplicateCheck('(02) 1234 5678')).toBe('61212345678');
    expect(normalizePhoneForDuplicateCheck('+61 (0) 2 1234 5678')).toBe('61212345678');
  });

  it('strips punctuation but leaves non-Australian country codes intact', () => {
    expect(normalizePhoneForDuplicateCheck('+1 (415) 555-0100')).toBe('14155550100');
    expect(normalizePhoneForDuplicateCheck(null)).toBe('');
  });
});
