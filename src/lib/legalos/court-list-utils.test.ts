import { expect, it } from 'vitest';
import { courtListRange, groupEventsByDay } from './court-list-utils';

it('groups Sydney court listings across the spring clock change with an exclusive Monday cutoff', () => {
  const zone = 'Australia/Sydney';
  const range = courtListRange('this-week', new Date('2026-10-04T12:59:00Z'), zone);
  expect(range.from.toISOString()).toBe('2026-09-27T14:00:00.000Z');
  expect(range.to.toISOString()).toBe('2026-10-04T13:00:00.000Z');
  const groups = groupEventsByDay([
    { starts_at: '2026-10-04T13:00:00Z' },
    { starts_at: '2026-10-04T12:59:00Z' },
    { starts_at: '2026-10-03T14:00:00Z' },
  ], zone);
  expect(groups.map(group => [group.key, group.events.length])).toEqual([['2026-10-04', 2], ['2026-10-05', 1]]);
});
