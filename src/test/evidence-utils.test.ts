import { describe, expect, it } from 'vitest';
import { custodyEventLabel, evidenceTypeLabel, sortCustodyEvents } from '@/lib/legalos/evidence-utils';

describe('matter evidence helpers', () => {
  it('labels evidence and custody event types', () => {
    expect(evidenceTypeLabel('forensic')).toBe('Forensic material');
    expect(custodyEventLabel('transferred')).toBe('Transferred');
    expect(custodyEventLabel('unexpected')).toBe('unexpected');
  });
  it('sorts custody history newest first without mutating the source', () => {
    const source = [
      { id: 'a', occurred_at: '2026-12-10T10:00:00Z' },
      { id: 'b', occurred_at: '2026-12-12T10:00:00Z' },
      { id: 'c', occurred_at: '2026-12-12T10:00:00Z' },
    ];
    const result = sortCustodyEvents(source);
    expect(result.map(item => item.id)).toEqual(['c','b','a']);
    expect(source.map(item => item.id)).toEqual(['a','b','c']);
  });
});
