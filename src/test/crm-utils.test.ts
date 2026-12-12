import { describe, expect, it } from 'vitest';

import { canManuallySetEnquiryStatus, normalizePhoneForDuplicateCheck } from '@/lib/legalos/crm-utils';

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

describe('manual enquiry status changes', () => {
  it('allows normal pipeline progress without claiming a client was created', () => {
    expect(canManuallySetEnquiryStatus('new', 'contacted')).toBe(true);
    expect(canManuallySetEnquiryStatus('contacted', 'consultation_booked')).toBe(true);
    expect(canManuallySetEnquiryStatus('new', 'declined')).toBe(true);
  });

  it('blocks manually converting an enquiry without a linked client workflow', () => {
    expect(canManuallySetEnquiryStatus('new', 'converted')).toBe(false);
    expect(canManuallySetEnquiryStatus('consultation_booked', 'converted')).toBe(false);
  });

  it('preserves existing converted records but does not permit unknown statuses', () => {
    expect(canManuallySetEnquiryStatus('converted', 'converted')).toBe(true);
    expect(canManuallySetEnquiryStatus('new', 'unexpected')).toBe(false);
  });
});
