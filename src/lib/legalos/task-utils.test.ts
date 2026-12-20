import { describe, expect, it } from 'vitest';
import { getTaskCountWindow, getTaskCounts, matchesTaskFilters } from './task-utils';

const now = Date.parse('2026-12-20T04:00:00.000Z'); // 3 pm in Sydney
const bounds = getTaskCountWindow(new Date(now), 'Australia/Sydney');
const tasks = [
  { id: 'overdue-today', title: 'Call the registry', due_at: '2026-12-20T02:00:00.000Z', assignee_id: null, completed: false, created_at: '2026-12-19T00:00:00.000Z' },
  { id: 'still-due-today', title: 'Review submissions', due_at: '2026-12-20T06:00:00.000Z', assignee_id: null, completed: false, created_at: '2026-12-19T00:00:00.000Z' },
  { id: 'due-tomorrow', title: 'Prepare hearing bundle', due_at: '2026-12-20T14:00:00.000Z', assignee_id: null, completed: false, created_at: '2026-12-19T00:00:00.000Z' },
  { id: 'completed-today', title: 'Send confirmation', due_at: '2026-12-20T05:00:00.000Z', assignee_id: null, completed: true, created_at: '2026-12-19T00:00:00.000Z' },
];

describe('task due-date classifications', () => {
  it('keeps overdue tasks out of the still-due-today count', () => {
    expect(getTaskCounts(tasks, now, bounds)).toEqual({
      open: 3,
      overdue: 1,
      dueToday: 1,
      dueSoon: 1,
      completed: 1,
    });
  });

  it('filters overdue and still-due-today tasks as separate groups', () => {
    const base = { status: 'open' as const, assignment: 'everyone' as const, search: '' };
    const overdue = tasks.filter(task => matchesTaskFilters(task, { ...base, due: 'overdue' }, null, now, bounds));
    const dueToday = tasks.filter(task => matchesTaskFilters(task, { ...base, due: 'today' }, null, now, bounds));

    expect(overdue.map(task => task.id)).toEqual(['overdue-today']);
    expect(dueToday.map(task => task.id)).toEqual(['still-due-today']);
    const next7 = tasks.filter(task => matchesTaskFilters(task, { ...base, due: 'next7' }, null, now, bounds));
    expect(next7.map(task => task.id)).toEqual(['due-tomorrow']);
  });
});
