import { describe, expect, it } from 'vitest';
import { findMattersWithoutNextAction, getDailyGreeting } from '@/lib/legalos/dashboard-utils';

describe('firm dashboard matter attention list', () => {
  it('finds matters without an incomplete task and preserves oldest-first order', () => {
    const matters = [
      { id: 'matter-1', opened_on: '2025-01-01' },
      { id: 'matter-2', opened_on: '2025-02-01' },
      { id: 'matter-3', opened_on: '2025-03-01' },
    ];
    expect(findMattersWithoutNextAction(matters, ['matter-2'])).toEqual([
      matters[0], matters[2],
    ]);
  });

  it('handles large matter lists without an arbitrary client-side cap', () => {
    const matters = Array.from({ length: 750 }, (_, index) => ({ id: `matter-${index}` }));
    const mattersWithTasks = Array.from({ length: 700 }, (_, index) => `matter-${index}`);
    const result = findMattersWithoutNextAction(matters, mattersWithTasks);
    expect(result).toHaveLength(50);
    expect(result[0]?.id).toBe('matter-700');
    expect(result.at(-1)?.id).toBe('matter-749');
  });

  it('treats general firm tasks as unrelated to a matter next action', () => {
    expect(findMattersWithoutNextAction([{ id: 'matter-1' }], [])).toEqual([{ id: 'matter-1' }]);
  });
});


describe('Today page greeting', () => {
  it('uses the local hour when no workspace timezone is supplied', () => {
    expect(getDailyGreeting(new Date(2026, 11, 16, 8))).toBe('Good morning');
    expect(getDailyGreeting(new Date(2026, 11, 16, 12))).toBe('Good afternoon');
    expect(getDailyGreeting(new Date(2026, 11, 16, 16, 59))).toBe('Good afternoon');
    expect(getDailyGreeting(new Date(2026, 11, 16, 17))).toBe('Good evening');
  });

  it('uses the selected workspace timezone rather than the browser timezone', () => {
    const instant = new Date('2026-12-20T00:30:00.000Z');
    expect(getDailyGreeting(instant, 'Australia/Sydney')).toBe('Good morning');
    expect(getDailyGreeting(instant, 'America/Los_Angeles')).toBe('Good afternoon');
    expect(getDailyGreeting(instant, 'America/New_York')).toBe('Good evening');
  });

  it('falls back to the local hour if a saved timezone is invalid', () => {
    expect(getDailyGreeting(new Date(2026, 11, 16, 8), 'Not/A-Timezone')).toBe('Good morning');
  });
});
