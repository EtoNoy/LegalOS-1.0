import { describe, expect, it } from 'vitest';
import { courtListRange, groupEventsByDay } from '@/lib/legalos/court-list-utils';

describe('court list utils', () => {
  it('runs this week from Monday to the following Monday', () => {
    const wednesday = new Date(2026, 11, 16, 15, 0);
    const { from, to } = courtListRange('this-week', wednesday);
    expect([from.getFullYear(), from.getMonth(), from.getDate()]).toEqual([2026, 11, 14]);
    expect([to.getFullYear(), to.getMonth(), to.getDate()]).toEqual([2026, 11, 21]);
  });

  it('treats Sunday as the end of the week', () => {
    const { from } = courtListRange('this-week', new Date(2026, 11, 20, 9, 0));
    expect(from.getDate()).toBe(14);
  });

  it('starts rolling ranges today and spans the requested days', () => {
    const { from, to } = courtListRange('next-14', new Date(2026, 11, 16, 15, 0));
    expect(from.getHours()).toBe(0);
    expect(Math.round((to.getTime() - from.getTime()) / 86400000)).toBe(14);
  });

  it('groups by local day in time order and skips bad dates', () => {
    const groups = groupEventsByDay([
      { id: 'c', starts_at: new Date(2026, 11, 17, 9, 30).toISOString() },
      { id: 'a', starts_at: new Date(2026, 11, 16, 14, 0).toISOString() },
      { id: 'b', starts_at: new Date(2026, 11, 16, 9, 0).toISOString() },
      { id: 'x', starts_at: 'nope' },
    ]);
    expect(groups.map(group => group.events.map(event => event.id))).toEqual([['b', 'a'], ['c']]);
  });
});
