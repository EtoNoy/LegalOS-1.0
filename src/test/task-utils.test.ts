import { describe, expect, it } from 'vitest';
import { getTaskCountWindow, getTaskCounts, isTaskOverdue, matchesTaskFilters, sortTasksByPriority, toLocalDateTimeInput } from '@/lib/legalos/task-utils';

const now = new Date(2026, 11, 13, 12, 0, 0).getTime();
const base = {
  id: 'task-1',
  title: 'Call client',
  due_at: null as string | null,
  assignee_id: 'user-1' as string | null,
  completed: false,
  created_at: '2026-12-12T10:00:00.000Z',
};

describe('task due-state and filtering', () => {
  it('handles overdue and invalid dates without treating invalid dates as overdue', () => {
    expect(isTaskOverdue({ due_at: '2026-12-12T10:00:00.000Z', completed: false }, now)).toBe(true);
    expect(isTaskOverdue({ due_at: 'not-a-date', completed: false }, now)).toBe(false);
    expect(isTaskOverdue({ due_at: '2026-12-12T10:00:00.000Z', completed: true }, now)).toBe(false);
  });

  it('filters tasks due today using local calendar boundaries', () => {
    const dueToday = { ...base, due_at: new Date(2026, 11, 13, 18).toISOString() };
    const dueTomorrow = { ...base, due_at: new Date(2026, 11, 14, 9).toISOString() };
    const filters = { status: 'open' as const, assignment: 'everyone' as const, due: 'today' as const, search: '' };
    expect(matchesTaskFilters(dueToday, filters, 'user-1', now)).toBe(true);
    expect(matchesTaskFilters(dueTomorrow, filters, 'user-1', now)).toBe(false);
  });

  it('combines status, assignment, due date and search filters', () => {
    const task = { ...base, title: 'Prepare contract', due_at: new Date(2026, 11, 13, 18).toISOString() };
    expect(matchesTaskFilters(task, {
      status: 'open', assignment: 'mine', due: 'today', search: 'contract', searchContext: 'MAT-01 conveyance',
    }, 'user-1', now)).toBe(true);
    expect(matchesTaskFilters(task, {
      status: 'open', assignment: 'unassigned', due: 'today', search: 'contract',
    }, 'user-1', now)).toBe(false);
  });
});

describe('task counts and priority sorting', () => {
  it('counts open, overdue, due today, due soon and completed tasks', () => {
    const tasks = [
      { ...base, due_at: new Date(2026, 11, 12, 10).toISOString() },
      { ...base, id: 'today', due_at: new Date(2026, 11, 13, 18).toISOString() },
      { ...base, id: 'soon', due_at: new Date(2026, 11, 17, 13).toISOString() },
      { ...base, id: 'done', completed: true, due_at: new Date(2026, 11, 12, 10).toISOString() },
      { ...base, id: 'undated' },
    ];
    expect(getTaskCounts(tasks, now)).toEqual({ open: 4, overdue: 1, dueToday: 1, dueSoon: 1, completed: 1 });
  });

  it('sorts open work ahead of completed work and earlier deadlines first', () => {
    const tasks = [
      { ...base, id: 'completed', completed: true, due_at: new Date(2026, 11, 13, 18).toISOString() },
      { ...base, id: 'undated', due_at: null },
      { ...base, id: 'later', due_at: new Date(2026, 11, 18, 13).toISOString() },
      { ...base, id: 'overdue', due_at: new Date(2026, 11, 12, 13).toISOString() },
    ];
    expect(sortTasksByPriority(tasks, now).map(task => task.id)).toEqual(['overdue', 'later', 'undated', 'completed']);
  });
});

describe('task editor date formatting', () => {
  it('converts valid ISO timestamps to local datetime input values', () => {
    expect(toLocalDateTimeInput('2026-12-13T12:34:00.000Z')).toMatch(/^2026-12-13T/);
  });

  it('returns an empty value for missing or invalid dates', () => {
    expect(toLocalDateTimeInput(null)).toBe('');
    expect(toLocalDateTimeInput('not-a-date')).toBe('');
  });
});


describe('task workspace date boundaries', () => {
  it('provides every required server input and preserves local calendar-day boundaries', () => {
    const date = new Date(2026, 11, 16, 14, 30, 0);
    const window = getTaskCountWindow(date);
    expect(window.now).toBe(date.toISOString());
    expect(window.todayStart).toBe(new Date(2026, 11, 16, 0, 0, 0).toISOString());
    expect(window.tomorrowStart).toBe(new Date(2026, 11, 17, 0, 0, 0).toISOString());
    expect(window.next7End).toBe(new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString());
  });
});
