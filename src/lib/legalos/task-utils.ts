import { civilDayWindow } from './scheduling';
export type TaskCountWindow = { now: string; todayStart: string; tomorrowStart: string; next7End: string };

/** Build the date boundaries required by the firm task summary, using the user's local day. */
export function getTaskCountWindow(date = new Date(), zone?: string): TaskCountWindow {
  const { todayStart, tomorrowStart } = zone ? civilDayWindow(date, zone) : deviceWindow(date);
  return {
    now: date.toISOString(),
    todayStart: todayStart.toISOString(),
    tomorrowStart: tomorrowStart.toISOString(),
    next7End: new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

function deviceWindow(date: Date) {
  const todayStart = new Date(date);
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  return { todayStart, tomorrowStart };
}

export type TaskStatusFilter = 'open' | 'all' | 'completed';
export type TaskAssignmentFilter = 'everyone' | 'mine' | 'unassigned';
export type TaskDueFilter = 'all' | 'overdue' | 'today' | 'next7' | 'no_date';

export type TaskFilterRecord = {
  id: string;
  title: string;
  due_at: string | null;
  assignee_id: string | null;
  completed: boolean;
  created_at: string;
};

export type TaskFilters = {
  status: TaskStatusFilter;
  assignment: TaskAssignmentFilter;
  due: TaskDueFilter;
  search: string;
  searchContext?: string;
};

export function isTaskOverdue(task: Pick<TaskFilterRecord, 'due_at' | 'completed'>, now = Date.now()): boolean {
  if (task.completed || !task.due_at) return false;
  const due = new Date(task.due_at).getTime();
  return Number.isFinite(due) && due < now;
}

export function matchesTaskFilters<T extends TaskFilterRecord>(
  task: T,
  filters: TaskFilters,
  userId: string | null | undefined,
  now = Date.now(),
  bounds = getTaskCountWindow(new Date(now)),
): boolean {
  const matchesStatus = filters.status === 'all'
    || (filters.status === 'open' ? !task.completed : task.completed);
  const matchesAssignment = filters.assignment === 'everyone'
    || (filters.assignment === 'mine' ? !!userId && task.assignee_id === userId : !task.assignee_id);
  const due = task.due_at ? new Date(task.due_at).getTime() : Number.NaN;
  const validDue = Number.isFinite(due);
  const startOfToday = new Date(bounds.todayStart);
  const endOfToday = new Date(bounds.tomorrowStart);
  const matchesDue = filters.due === 'all'
    || (filters.due === 'overdue' && isTaskOverdue(task, now))
    || (filters.due === 'today' && !task.completed && validDue && due >= startOfToday.getTime() && due < endOfToday.getTime())
    || (filters.due === 'next7' && !task.completed && validDue && due >= now && due <= now + 7 * 24 * 60 * 60 * 1000)
    || (filters.due === 'no_date' && !task.due_at);
  const search = filters.search.trim().toLocaleLowerCase();
  const matchesSearch = !search || `${task.title} ${filters.searchContext ?? ''}`.toLocaleLowerCase().includes(search);
  return matchesStatus && matchesAssignment && matchesDue && matchesSearch;
}

export function getTaskCounts<T extends TaskFilterRecord>(tasks: T[], now = Date.now(), bounds = getTaskCountWindow(new Date(now))) {
  const startOfToday = new Date(bounds.todayStart);
  const endOfToday = new Date(bounds.tomorrowStart);
  return tasks.reduce((counts, task) => {
    if (task.completed) {
      counts.completed += 1;
      return counts;
    }
    counts.open += 1;
    if (isTaskOverdue(task, now)) counts.overdue += 1;
    if (task.due_at) {
      const due = new Date(task.due_at).getTime();
      if (Number.isFinite(due) && due >= startOfToday.getTime() && due < endOfToday.getTime()) counts.dueToday += 1;
      if (Number.isFinite(due) && due >= now && due <= now + 7 * 24 * 60 * 60 * 1000) counts.dueSoon += 1;
    }
    return counts;
  }, { open: 0, overdue: 0, dueToday: 0, dueSoon: 0, completed: 0 });
}

export function sortTasksByPriority<T extends TaskFilterRecord>(tasks: T[], now = Date.now()): T[] {
  return [...tasks].sort((a, b) => {
    if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
    const aDue = a.due_at ? new Date(a.due_at).getTime() : Number.NaN;
    const bDue = b.due_at ? new Date(b.due_at).getTime() : Number.NaN;
    const aValid = Number.isFinite(aDue);
    const bValid = Number.isFinite(bDue);
    if (aValid !== bValid) return aValid ? -1 : 1;
    if (aValid && bValid && aDue !== bDue) return aDue - bDue;
    if (aValid && bValid) {
      const aOverdue = aDue < now;
      const bOverdue = bDue < now;
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export function toLocalDateTimeInput(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}
