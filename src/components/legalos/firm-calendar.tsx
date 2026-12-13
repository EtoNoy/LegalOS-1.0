import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, ArrowRight, CalendarDays, Clock3, ListTodo, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createFirmTask, getFirmTaskWorkspace } from '@/lib/legalos/firm.functions';
import { calendarDateKey, getCalendarDateRange, getCalendarMonthGrid, getCalendarWeekDates, type CalendarView } from '@/lib/legalos/calendar-utils';
import { isTaskOverdue } from '@/lib/legalos/task-utils';
import { toast } from 'sonner';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { Modal, PageHeading, SectionHeading, Status } from './primitives';

type TaskRow = {
  id: string;
  matter_id: string | null;
  title: string;
  due_at: string | null;
  assignee_id: string | null;
  completed: boolean;
  created_at: string;
};
type MatterRow = { id: string; title: string; reference: string | null; client_id: string };
type MemberRow = { user_id: string; role: string; full_name: string | null; email: string | null };

const PAGE_SIZE = 100;
const dateTitle = (date: Date, options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => date.toLocaleDateString('en-AU', options);
const taskTime = (value: string | null) => {
  if (!value) return 'No time';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Invalid time' : date.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' });
};
const taskDateKey = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : calendarDateKey(date);
};

export function FirmCalendar() {
  const { firm, userId } = useFirm();
  const firmId = firm?.id ?? '';
  const loadTasks = useServerFn(getFirmTaskWorkspace);
  const createTask = useServerFn(createFirmTask);
  const queryClient = useQueryClient();
  const [view, setView] = useState<CalendarView>('week');
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => calendarDateKey(new Date()));
  const [staff, setStaff] = useState('all');
  const [showCompleted, setShowCompleted] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskRow | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMatterId, setNewMatterId] = useState('');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [newDueAt, setNewDueAt] = useState('');

  const query = useInfiniteQuery({
    queryKey: ['firm', firmId, 'calendar-task-deadlines'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadTasks({ data: { firmId, offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.tasks.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId,
  });

  const createMutation = useMutation({
    mutationFn: () => {
      if (!newTitle.trim()) throw new Error('Enter a task title.');
      if (!newDueAt) throw new Error('Choose a deadline date and time.');
      const dueDate = new Date(newDueAt);
      if (Number.isNaN(dueDate.getTime())) throw new Error('Choose a valid deadline date and time.');
      return createTask({ data: {
        firmId,
        title: newTitle.trim(),
        matterId: newMatterId,
        dueAt: dueDate.toISOString(),
        assigneeId: newAssigneeId || userId || '',
      } });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
      ]);
      setShowCreate(false);
      setNewTitle('');
      setNewMatterId('');
      setNewAssigneeId('');
      toast.success('Task deadline created.');
    },
    onError: error => toast.error(error.message),
  });

  const openCreate = () => {
    setNewTitle('');
    setNewMatterId('');
    setNewAssigneeId(userId || members[0]?.user_id || '');
    setNewDueAt(selectedDate + 'T17:00');
    setShowCreate(true);
  };

  const tasks = (query.data?.pages.flatMap(page => page.tasks) ?? []) as TaskRow[];
  const totalTasks = query.data?.pages[0]?.totalTasks ?? 0;
  const matters = (query.data?.pages[0]?.matters ?? []) as MatterRow[];
  const members = (query.data?.pages[0]?.members ?? []) as MemberRow[];
  const matterById = useMemo(() => new Map(matters.map(matter => [matter.id, matter])), [matters]);
  const memberById = useMemo(() => new Map(members.map(member => [member.user_id, member])), [members]);
  const today = new Date();
  const todayKey = calendarDateKey(today);
  const visibleTasks = tasks.filter(task => !!task.due_at && (showCompleted || !task.completed) && (staff === 'all' || task.assignee_id === staff))
    .filter(task => taskDateKey(task.due_at) !== null)
    .sort((a, b) => new Date(a.due_at ?? 0).getTime() - new Date(b.due_at ?? 0).getTime());
  const tasksForDate = (date: Date) => {
    const key = calendarDateKey(date);
    return visibleTasks.filter(task => taskDateKey(task.due_at) === key);
  };
  const weekDates = getCalendarWeekDates(cursor);
  const monthDates = getCalendarMonthGrid(cursor);
  const range = getCalendarDateRange(cursor, view);
  const rangeTasks = visibleTasks.filter(task => {
    const time = new Date(task.due_at ?? '').getTime();
    return time >= range.start.getTime() && time < range.end.getTime();
  });
  const selectedDay = new Date(selectedDate + 'T12:00:00');
  const selectedDayTasks = tasksForDate(selectedDay);
  const openDueTasks = tasks.filter(task => !!task.due_at && !task.completed && (staff === 'all' || task.assignee_id === staff));
  const overdueCount = openDueTasks.filter(task => isTaskOverdue(task)).length;
  const dueTodayCount = openDueTasks.filter(task => taskDateKey(task.due_at) === todayKey).length;
  const nextSevenDays = new Date(today);
  nextSevenDays.setDate(nextSevenDays.getDate() + 7);
  const dueSoonCount = openDueTasks.filter(task => {
    const due = new Date(task.due_at ?? '').getTime();
    return due >= today.getTime() && due < nextSevenDays.getTime();
  }).length;
  const completedCount = tasks.filter(task => task.completed && (staff === 'all' || task.assignee_id === staff)).length;

  if (!firm) return <FirmOnboarding />;

  const shiftCursor = (direction: -1 | 1) => {
    const next = new Date(cursor);
    if (view === 'month' || view === 'agenda') next.setMonth(next.getMonth() + direction);
    else if (view === 'day') next.setDate(next.getDate() + direction);
    else next.setDate(next.getDate() + direction * 7);
    setCursor(next);
    setSelectedDate(calendarDateKey(next));
  };
  const goToday = () => {
    const now = new Date();
    setCursor(now);
    setSelectedDate(calendarDateKey(now));
  };
  const rangeLabel = view === 'day'
    ? dateTitle(selectedDay)
    : view === 'month' || view === 'agenda'
      ? cursor.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
      : dateTitle(weekDates[0] ?? cursor, { day: 'numeric', month: 'short' }) + ' – ' + dateTitle(weekDates[6] ?? cursor, { day: 'numeric', month: 'short', year: 'numeric' });

  const renderTask = (task: TaskRow, compact = false) => {
    const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
    const member = task.assignee_id ? memberById.get(task.assignee_id) : undefined;
    const overdue = isTaskOverdue(task);
    return <button type="button" key={task.id} className={'firm-calendar-task ' + (task.completed ? 'completed ' : '') + (overdue ? 'overdue ' : '') + (compact ? 'compact' : '')} onClick={() => setSelectedTask(task)}>
      <span className="firm-calendar-task-time">{taskTime(task.due_at)}</span>
      <span className="firm-calendar-task-title">{task.title}</span>
      {!compact && <span className="firm-calendar-task-context">{matter?.reference ? matter.reference + ' · ' : ''}{matter?.title ?? 'General firm task'} · {member?.full_name ?? member?.email ?? 'Unassigned'}</span>}
      {overdue && <span className="firm-calendar-task-flag">Overdue</span>}
    </button>;
  };

  return <>
    <PageHeading title="Calendar" subtitle="A live view of firm task deadlines and scheduled work.">
      <Button size="sm" variant="outline" asChild><Link to="/tasks"><ListTodo size={14}/> Task manager</Link></Button>
      <Button size="sm" disabled={query.isPending || !members.length} onClick={openCreate}><Plus size={14}/> Add deadline</Button>
    </PageHeading>
    <div className="notice-band"><CalendarDays size={15}/> Live task deadlines only · Appointment booking, court events, reminders and external calendar sync are not connected yet.</div>
    <div className="stats-row firm-calendar-stats">
      <div className="stat"><div className="stat-label">Overdue deadlines</div><div className="stat-number">{overdueCount}</div></div>
      <div className="stat"><div className="stat-label">Due today</div><div className="stat-number">{dueTodayCount}</div></div>
      <div className="stat"><div className="stat-label">Next 7 days</div><div className="stat-number">{dueSoonCount}</div></div>
      <div className="stat"><div className="stat-label">Completed tasks loaded</div><div className="stat-number">{completedCount}</div></div>
    </div>
    <div className="firm-calendar-toolbar">
      <div className="firm-calendar-navigation"><Button size="icon" variant="ghost" aria-label="Previous period" onClick={() => shiftCursor(-1)}><ArrowLeft size={16}/></Button><Button size="icon" variant="ghost" aria-label="Next period" onClick={() => shiftCursor(1)}><ArrowRight size={16}/></Button><strong>{rangeLabel}</strong><Button size="sm" variant="outline" onClick={goToday}>Today</Button></div>
      <div className="firm-calendar-controls"><select className="select-field" aria-label="Filter calendar by staff member" value={staff} onChange={event => setStaff(event.target.value)}><option value="all">All staff</option>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'}</option>)}</select><div className="firm-calendar-view-switch">{(['week', 'month', 'day', 'agenda'] as const).map(option => <Button key={option} size="sm" variant={view === option ? 'default' : 'ghost'} aria-pressed={view === option} onClick={() => { if (option === 'day') setSelectedDate(calendarDateKey(cursor)); setView(option); }}>{option[0]?.toUpperCase()}{option.slice(1)}</Button>)}</div></div>
    </div>
    <label className="firm-calendar-completed"><input type="checkbox" checked={showCompleted} onChange={event => setShowCompleted(event.target.checked)}/> Show completed tasks</label>
    {query.isPending ? <p role="status">Loading task deadlines…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message}</div> : <>
      {view === 'week' && <div className="firm-calendar-week-grid">{weekDates.map(date => {
        const key = calendarDateKey(date);
        const dayTasks = tasksForDate(date);
        return <section className={'firm-calendar-day ' + (key === todayKey ? 'today' : '')} key={key}>
          <button className="firm-calendar-day-heading" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}><span>{date.toLocaleDateString('en-AU', { weekday: 'short' })}</span><strong>{date.getDate()}</strong></button>
          <div className="firm-calendar-day-tasks">{dayTasks.length ? dayTasks.slice(0, 5).map(task => renderTask(task, true)) : <span className="firm-calendar-empty">No deadlines</span>}{dayTasks.length > 5 && <button className="firm-calendar-more" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}>+{dayTasks.length - 5} more</button>}</div>
        </section>;
      })}</div>}
      {view === 'month' && <div className="firm-calendar-month-grid">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <div className="firm-calendar-weekday" key={day}>{day}</div>)}{monthDates.map(date => {
        const key = calendarDateKey(date);
        const dayTasks = tasksForDate(date);
        return <section className={'firm-calendar-month-day ' + (date.getMonth() !== cursor.getMonth() ? 'outside ' : '') + (key === todayKey ? 'today' : '')} key={key}>
          <button className="firm-calendar-month-date" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}>{date.getDate()}</button>
          {dayTasks.slice(0, 3).map(task => renderTask(task, true))}
          {dayTasks.length > 3 && <button className="firm-calendar-more" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}>+{dayTasks.length - 3} more</button>}
        </section>;
      })}</div>}
      {view === 'day' && <section className="firm-calendar-agenda"><SectionHeading title={dateTitle(selectedDay)} subtitle={selectedDayTasks.length + ' deadline task' + (selectedDayTasks.length === 1 ? '' : 's')}/>{selectedDayTasks.length ? selectedDayTasks.map(task => renderTask(task)) : <div className="empty-state"><Clock3 size={24}/><h2>No task deadlines on this day</h2><p>Tasks without due dates will not appear in the calendar.</p><Button size="sm" variant="outline" asChild><Link to="/tasks">Open task manager</Link></Button></div>}</section>}
      {view === 'agenda' && <section className="firm-calendar-agenda"><SectionHeading title="Monthly agenda" subtitle={rangeTasks.length + ' deadline tasks in this month'}/>{rangeTasks.length ? <div className="firm-calendar-agenda-list">{rangeTasks.map(task => <div className="firm-calendar-agenda-item" key={task.id}><time>{dateTitle(new Date(task.due_at ?? ''), { weekday: 'short', day: 'numeric', month: 'short' })}</time>{renderTask(task)}</div>)}</div> : <div className="empty-state"><Clock3 size={24}/><h2>No task deadlines this month</h2><p>Change the month or check the task manager for tasks without due dates.</p></div>}</section>}
      <div className="live-records-pagination" aria-live="polite"><span>Loaded {tasks.length} of {totalTasks} firm tasks · Calendar shows tasks with due dates{query.hasNextPage ? ' · more tasks available' : ''}</span>{query.hasNextPage && <Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load next 100 tasks'}</Button>}</div>
    </>}
    {showCreate && <Modal title="Add task deadline" onClose={() => !createMutation.isPending && setShowCreate(false)}>
      <form className="form-stack" onSubmit={event => { event.preventDefault(); createMutation.mutate(); }}>
        <label>Task title<input className="field" required maxLength={200} autoFocus value={newTitle} onChange={event => setNewTitle(event.target.value)} placeholder="e.g. Review client documents"/></label>
        <label>Related matter (optional)<select className="select-field" value={newMatterId} onChange={event => setNewMatterId(event.target.value)}><option value="">General firm task</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
        <label>Assign to<select className="select-field" value={newAssigneeId || userId || ''} onChange={event => setNewAssigneeId(event.target.value)}>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}</select></label>
        <label>Deadline<input className="field" type="datetime-local" required value={newDueAt} onChange={event => setNewDueAt(event.target.value)}/></label>
        <p className="sample-note">This creates a real task deadline in LegalOS. It does not create a court event or calendar appointment.</p>
        <div className="heading-actions"><Button type="button" variant="outline" disabled={createMutation.isPending} onClick={() => setShowCreate(false)}>Cancel</Button><Button type="submit" disabled={createMutation.isPending || !members.length}>{createMutation.isPending ? 'Creating…' : 'Create deadline'}</Button></div>
      </form>
    </Modal>}
    {selectedTask && <Modal title={selectedTask.title} onClose={() => setSelectedTask(null)}><dl className="detail-list"><div><dt>Due</dt><dd>{selectedTask.due_at ? dateTitle(new Date(selectedTask.due_at)) + ' · ' + taskTime(selectedTask.due_at) : 'No due date'}</dd></div><div><dt>Matter</dt><dd>{selectedTask.matter_id ? matterById.get(selectedTask.matter_id)?.title ?? 'Matter record unavailable' : 'General firm task'}</dd></div><div><dt>Assigned to</dt><dd>{selectedTask.assignee_id ? memberById.get(selectedTask.assignee_id)?.full_name ?? memberById.get(selectedTask.assignee_id)?.email ?? 'Assigned member' : 'Unassigned'}</dd></div><div><dt>Status</dt><dd><Status value={selectedTask.completed ? 'Completed' : isTaskOverdue(selectedTask) ? 'Overdue' : 'Open'}/></dd></div></dl><Button size="sm" asChild><Link to="/tasks">Open task manager</Link></Button></Modal>}
  </>;
}
