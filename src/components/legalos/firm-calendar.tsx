import { useScheduleZone } from './schedule-zone';
import { dateKeyAt, deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { useTaskClock } from '@/hooks/use-task-clock';
import { TaskChangeNotice } from './task-change-notice';
import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Circle, Clock3, ListTodo, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createFirmTask, getFirmTaskWorkspace, updateFirmTask } from '@/lib/legalos/firm.functions';
import { setClientFollowUpCompleted } from '@/lib/legalos/crm.functions';
import { calendarDateKey, getCalendarDateRange, getCalendarMonthGrid, getCalendarWeekDates, shiftCalendarDate, type CalendarView } from '@/lib/legalos/calendar-utils';
import { getTaskCountWindow, isTaskOverdue } from '@/lib/legalos/task-utils';
import { getFirmEvents } from '@/lib/legalos/events.functions';
import { getUserPreferences } from '@/lib/legalos/firm.functions';
import { EVENT_KINDS, EVENT_KIND_LABELS, eventUrgency, filterEventsByKind, findCourtDateConflicts, isActiveEvent, type EventKind, type EventKindFilter } from '@/lib/legalos/event-utils';
import { toast } from 'sonner';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { Modal, PageHeading, SectionHeading, Status } from './primitives';
import { CalendarFeedButton } from './calendar-feed';
import { useGlobalSearchRequest } from './global-search-context';

type TaskRow = {
  updated_at: string;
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
export function FirmCalendar() {
  const [editingTask, setEditingTask] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const zone = useScheduleZone(editingTask || showCreate);
  const time = useMemo(() => new Intl.DateTimeFormat('en-AU', { timeZone: zone, hour: '2-digit', minute: '2-digit' }), [zone]);
  const taskTime = (value: string | null) => value ? time.format(new Date(value)) : 'No time';
  // Grid utilities use local Date fields as civil coordinates only.
  const gridDate = (value: string | number) => new Date(dateKeyAt(value, zone) + 'T12:00:00');
  const keys = new Map<string, string>();
  function taskDateKey(value: string | null) {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    const key = keys.get(value) ?? dateKeyAt(value, zone);
    keys.set(value, key);
    return key;
  }
  function byDay<T>(rows: T[], timestamp: (row: T) => string | null) {
    const groups = new Map<string, T[]>();
    for (const row of rows) {
      const key = taskDateKey(timestamp(row));
      if (!key) continue;
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    return (date: Date) => groups.get(calendarDateKey(date)) ?? [];
  }
  const { firm, userId } = useFirm();
  const { openRecord } = useGlobalSearchRequest();
  const firmId = firm?.id ?? '';
  const loadTasks = useServerFn(getFirmTaskWorkspace);
  const createTask = useServerFn(createFirmTask);
  const saveTask = useServerFn(updateFirmTask);
  const setCompleted = useServerFn(setClientFollowUpCompleted);
  const loadEvents = useServerFn(getFirmEvents);
  const queryClient = useQueryClient();
  const [view, setView] = useState<CalendarView>('week');
  const [weekStart, setWeekStart] = useState<'monday' | 'sunday'>('monday');
  const [dateFormat, setDateFormat] = useState<'dd/mm/yyyy' | 'yyyy-mm-dd' | 'mm/dd/yyyy'>('dd/mm/yyyy');
  const getPersonalPreferences = useServerFn(getUserPreferences);
  const personalPreferencesQuery = useQuery({
    queryKey: ['user-preferences', userId],
    queryFn: () => getPersonalPreferences(),
    enabled: !!userId,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (!personalPreferencesQuery.isSuccess && !personalPreferencesQuery.isError) return;
    const preferences = personalPreferencesQuery.data;
    if (preferences) {
      setWeekStart(preferences.weekStart);
      setDateFormat(preferences.dateFormat);
      setView(preferences.calendarView);
      return;
    }
    try {
      const raw = localStorage.getItem(`legalos-preferences:${userId ?? 'local'}`);
      const legacy = raw ? JSON.parse(raw) as { weekStart?: unknown; calendarView?: unknown; dateFormat?: unknown } : {};
      setWeekStart(legacy.weekStart === 'sunday' ? 'sunday' : 'monday');
      setDateFormat(legacy.dateFormat === 'yyyy-mm-dd' || legacy.dateFormat === 'mm/dd/yyyy' ? legacy.dateFormat : 'dd/mm/yyyy');
      setView(legacy.calendarView === 'day' || legacy.calendarView === 'month' || legacy.calendarView === 'agenda' ? legacy.calendarView : 'week');
    } catch {
      setWeekStart('monday');
      setDateFormat('dd/mm/yyyy');
      setView('week');
    }
  }, [personalPreferencesQuery.isSuccess, personalPreferencesQuery.isError, personalPreferencesQuery.data, userId]);
  const [cursor, setCursor] = useState(() => gridDate(Date.now()));
  const [selectedDate, setSelectedDate] = useState(() => dateKeyAt(Date.now(), zone));
  const [staff, setStaff] = useState('all');
  const [eventKindFilter, setEventKindFilter] = useState<EventKindFilter>('all');
  const [showCompleted, setShowCompleted] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskRow | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMatterId, setEditMatterId] = useState('');
  const [editAssigneeId, setEditAssigneeId] = useState('');
  const [editDueAt, setEditDueAt] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newMatterId, setNewMatterId] = useState('');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [newDueAt, setNewDueAt] = useState('');

  const dateLocale = dateFormat === 'mm/dd/yyyy' ? 'en-US' : dateFormat === 'yyyy-mm-dd' ? 'sv-SE' : 'en-AU';
  const dateTitle = (date: Date, options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => date.toLocaleDateString(dateLocale, options);

  const { now: clockTime, todayStart } = useTaskClock(zone);
  const query = useInfiniteQuery({
    queryKey: ['firm', firmId, 'calendar-task-deadlines', todayStart, zone],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadTasks({ data: { firmId, offset: pageParam, limit: PAGE_SIZE, ...getTaskCountWindow(new Date(), zone) } }),
    getNextPageParam: (lastPage, pages) => lastPage.tasks.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId,
  });

  const eventRange = useMemo(() => {
    const anchor = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    return { from: new Date(anchor.getFullYear(), anchor.getMonth() - 1, 20).toISOString(), to: new Date(anchor.getFullYear(), anchor.getMonth() + 2, 10).toISOString() };
  }, [cursor]);
  const eventsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'events', 'calendar', eventRange.from, eventRange.to],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadEvents({ data: { firmId, from: eventRange.from, to: eventRange.to, offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: lastPage => lastPage.offset + lastPage.events.length < lastPage.total
      ? lastPage.offset + lastPage.events.length
      : undefined,
    enabled: !!firmId,
  });
  const courtEvents = eventsQuery.data?.pages.flatMap(page => page.events) ?? [];
  const totalCourtEvents = eventsQuery.data?.pages[0]?.total ?? 0;
  const visibleCourtEvents = filterEventsByKind(courtEvents.filter(event => staff === 'all' || event.responsible_user_id === staff), eventKindFilter);
  const courtConflicts = findCourtDateConflicts(courtEvents).filter(conflict => staff === 'all' || conflict.responsibleUserId === staff);
  const conflictEventIds = new Set(courtConflicts.flatMap(conflict => [conflict.first.id, conflict.second.id]));
  const eventsForDate = byDay(visibleCourtEvents, event => event.starts_at);
  const renderEvent = (event: (typeof courtEvents)[number], compact = false) => {
    const urgent = isActiveEvent(event) && eventUrgency(event.starts_at) === 'urgent';
    const conflict = conflictEventIds.has(event.id);
    return <button type="button" key={event.id} className={'firm-calendar-task ' + (urgent ? 'overdue ' : '') + (conflict ? 'conflict ' : '') + (isActiveEvent(event) ? '' : 'completed ') + (compact ? 'compact' : '')} title={[event.client_name, event.matter_title, event.court, 'Open matter dates', conflict ? 'Potential overlap for responsible solicitor' : ''].filter(Boolean).join(' · ')} aria-label={`Open matter dates: ${event.matter_reference ? event.matter_reference + ' · ' : ''}${event.matter_title ?? event.title} · ${dateTitle(gridDate(event.starts_at))}`} onClick={() => openRecord({ id: event.matter_id, kind: 'Matter', title: event.matter_title ?? event.title, destination: 'matters', tab: 'dates' })}>
      <span className="firm-calendar-task-time">{taskTime(event.starts_at)}</span>
      <span className="firm-calendar-task-title">{EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind}: {event.client_name ?? event.matter_title ?? event.title}</span>
      {!compact && <span className="firm-calendar-task-context">{event.matter_reference ? event.matter_reference + ' · ' : ''}{event.matter_title}{event.court ? ' · ' + event.court : ''}{event.responsible_name ? ' · ' + event.responsible_name : ''}{event.status !== 'scheduled' ? ' · ' + event.status : ''}</span>}
      {conflict && <span className="firm-calendar-task-flag">Possible overlap</span>}
    </button>;
  };

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!selectedTask) throw new Error('Choose a task first.');
      if (!editTitle.trim()) throw new Error('Enter a task title.');
      return saveTask({ data: {
        firmId, taskId: selectedTask.id, action: 'edit', expectedUpdatedAt: selectedTask.updated_at, title: editTitle.trim(), matterId: editMatterId,
        dueAt: deadlineInstant(editDueAt, zone, selectedTask.due_at), assigneeId: editAssigneeId,
      } });
    },
    onSuccess: async result => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId] }),
      ]);
      setSelectedTask(current => current?.id === result.id ? result : current);
      setEditingTask(false);
      toast.success('Task updated.');
    },
    onError: error => { toast.error(error.message); void query.refetch(); },
  });

  const completionMutation = useMutation({
    mutationFn: (task: TaskRow) => setCompleted({ data: { firmId, taskId: task.id, expectedUpdatedAt: task.updated_at, completed: !task.completed } }),
    onSuccess: async (_result, task) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId] }),
      ]);
      setSelectedTask(current => current?.id === task.id ? _result : current);
      toast.success(task.completed ? 'Task reopened.' : 'Task marked complete.');
    },
    onError: error => { toast.error(error.message); void query.refetch(); },
  });

  const startEditingTask = () => {
    if (!selectedTask) return;
    setEditTitle(selectedTask.title);
    setEditMatterId(selectedTask.matter_id ?? '');
    setEditAssigneeId(selectedTask.assignee_id ?? '');
    setEditDueAt(wallInput(selectedTask.due_at, zone));
    setEditingTask(true);
  };

  const createMutation = useMutation({
    mutationFn: () => {
      if (!newTitle.trim()) throw new Error('Enter a task title.');
      if (!newDueAt) throw new Error('Choose a deadline date and time.');
      const dueDate = new Date(deadlineInstant(newDueAt, zone));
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

  const tasks = useMemo(() => (query.data?.pages.flatMap(page => page.tasks) ?? []) as TaskRow[], [query.data]);
  const latestTask = selectedTask ? tasks.find(task => task.id === selectedTask.id) : undefined;
  const changedTask = latestTask && latestTask.updated_at !== selectedTask?.updated_at ? latestTask : undefined;
  const totalTasks = query.data?.pages[0]?.totalTasks ?? 0;
  const matters = useMemo(() => (query.data?.pages[0]?.matters ?? []) as MatterRow[], [query.data]);
  const members = useMemo(() => (query.data?.pages[0]?.members ?? []) as MemberRow[], [query.data]);
  const matterById = useMemo(() => new Map(matters.map(matter => [matter.id, matter])), [matters]);
  const memberById = useMemo(() => new Map(members.map(member => [member.user_id, member])), [members]);
  const today = new Date(clockTime);
  const todayKey = dateKeyAt(today, zone);
  const visibleTasks = tasks.filter(task => !!task.due_at && (showCompleted || !task.completed) && (staff === 'all' || task.assignee_id === staff))
    .filter(task => taskDateKey(task.due_at) !== null)
    .sort((a, b) => new Date(a.due_at ?? 0).getTime() - new Date(b.due_at ?? 0).getTime());
  const tasksForDate = byDay(visibleTasks, task => task.due_at);
  const weekDates = getCalendarWeekDates(cursor, weekStart);
  const monthDates = getCalendarMonthGrid(cursor, weekStart);
  const range = getCalendarDateRange(cursor, view, weekStart);
  const rangeTasks = visibleTasks.filter(task => {
    const day = taskDateKey(task.due_at);
    return day && day >= calendarDateKey(range.start) && day < calendarDateKey(range.end);
  });
  const selectedDay = new Date(selectedDate + 'T12:00:00');
  const selectedDayTasks = tasksForDate(selectedDay);
  const openDueTasks = tasks.filter(task => !!task.due_at && !task.completed && (staff === 'all' || task.assignee_id === staff));
  const overdueCount = openDueTasks.filter(task => isTaskOverdue(task)).length;
  const dueTodayCount = openDueTasks.filter(task => taskDateKey(task.due_at) === todayKey).length;
  const nextSevenDays = clockTime + 7 * 86400000;
  const dueSoonCount = openDueTasks.filter(task => {
    const due = new Date(task.due_at ?? '').getTime();
    return due >= today.getTime() && due <= nextSevenDays;
  }).length;
  const completedCount = tasks.filter(task => task.completed && (staff === 'all' || task.assignee_id === staff)).length;

  if (!firm) return <FirmOnboarding />;

  const shiftCursor = (direction: -1 | 1) => {
    const next = shiftCalendarDate(cursor, view, direction);
    setCursor(next);
    setSelectedDate(calendarDateKey(next));
  };
  const goToday = () => {
    const now = gridDate(Date.now());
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
    <PageHeading eyebrow="SCHEDULE & DEADLINES" title="Calendar" subtitle={`Times in ${zone}`}>
      <Button size="sm" variant="outline" asChild><Link to="/court-list">Court list</Link></Button>
      <CalendarFeedButton/>
      <Button size="sm" variant="outline" asChild><Link to="/tasks"><ListTodo size={14}/> Task manager</Link></Button>
      <Button size="sm" disabled={query.isPending || !members.length} onClick={openCreate}><Plus size={14}/> Add deadline</Button>
    </PageHeading>
    <div className="notice-band"><CalendarDays size={15}/> Task deadlines and court dates (shown first, red within 48 hours). Add court dates from each matter’s Dates tab. Use Phone reminders to get alerts in your phone’s calendar.</div>
    {eventsQuery.isPending && <p role="status">Loading court dates…</p>}
    {eventsQuery.error && <div className="notice-band" role="alert">{eventsQuery.error.message}</div>}
    {!!courtConflicts.length && <div className="notice-band mt-4" role="alert"><AlertTriangle size={16}/><div><strong>{courtConflicts.length} potential court scheduling conflict{courtConflicts.length === 1 ? '' : 's'}</strong><p className="mt-1">These scheduled matters share the same responsible solicitor and have overlapping recorded times. Confirm actual attendance and travel arrangements; the responsible solicitor is not necessarily the attending lawyer.</p><ul className="mt-2 space-y-3">{courtConflicts.slice(0, 10).map(conflict => <li key={conflict.first.id + ':' + conflict.second.id}><div>{conflict.first.responsible_name || conflict.first.responsible_user_id} · {dateTitle(gridDate(conflict.first.starts_at), { day: 'numeric', month: 'short' })} {taskTime(conflict.first.starts_at)}</div><div className="flex flex-wrap gap-2 mt-1"><Button size="sm" variant="outline" onClick={() => openRecord({ id: conflict.first.matter_id, kind: 'Matter', title: conflict.first.matter_title ?? 'Matter', destination: 'matters', tab: 'dates' })}>Review {conflict.first.matter_reference || 'first matter'}</Button><Button size="sm" variant="outline" onClick={() => openRecord({ id: conflict.second.matter_id, kind: 'Matter', title: conflict.second.matter_title ?? 'Matter', destination: 'matters', tab: 'dates' })}>Review {conflict.second.matter_reference || 'second matter'}</Button></div></li>)}</ul>{courtConflicts.length > 10 && <p className="mt-1">Showing 10 of {courtConflicts.length} possible conflicts.</p>}</div></div>}
    <div className="stats-row firm-calendar-stats">
      <div className="stat"><div className="stat-label">Overdue deadlines</div><div className="stat-number">{overdueCount}</div></div>
      <div className="stat"><div className="stat-label">Due today</div><div className="stat-number">{dueTodayCount}</div></div>
      <div className="stat"><div className="stat-label">Next 7 days</div><div className="stat-number">{dueSoonCount}</div></div>
      <div className="stat"><div className="stat-label">Completed tasks loaded</div><div className="stat-number">{completedCount}</div></div>
    </div>
    <div className="firm-calendar-toolbar">
      <div className="firm-calendar-navigation"><Button size="icon" variant="ghost" aria-label="Previous period" onClick={() => shiftCursor(-1)}><ArrowLeft size={16}/></Button><Button size="icon" variant="ghost" aria-label="Next period" onClick={() => shiftCursor(1)}><ArrowRight size={16}/></Button><strong>{rangeLabel}</strong><Button size="sm" variant="outline" onClick={goToday}>Today</Button></div>
      <div className="firm-calendar-controls"><select className="select-field" aria-label="Filter calendar by staff member" value={staff} onChange={event => setStaff(event.target.value)}><option value="all">All staff</option>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'}</option>)}</select><select className="select-field" aria-label="Filter calendar by court event type" value={eventKindFilter} onChange={event => setEventKindFilter(event.target.value as EventKindFilter)}><option value="all">All event types</option>{EVENT_KINDS.map(kind => <option key={kind} value={kind}>{EVENT_KIND_LABELS[kind]}</option>)}</select><div className="firm-calendar-view-switch">{(['week', 'month', 'day', 'agenda'] as const).map(option => <Button key={option} size="sm" variant={view === option ? 'default' : 'ghost'} aria-pressed={view === option} onClick={() => { if (option === 'day') setSelectedDate(calendarDateKey(cursor)); setView(option); }}>{option[0]?.toUpperCase()}{option.slice(1)}</Button>)}</div></div>
    </div>
    <label className="firm-calendar-completed"><input type="checkbox" checked={showCompleted} onChange={event => setShowCompleted(event.target.checked)}/> Show completed tasks</label>
    {eventsQuery.hasNextPage && <div className="live-records-pagination" aria-live="polite"><span>Loaded {courtEvents.length} of {totalCourtEvents} court dates. Load remaining dates to complete the calendar and conflict review.</span><Button size="sm" variant="outline" disabled={eventsQuery.isFetchingNextPage} onClick={() => eventsQuery.fetchNextPage()}>{eventsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 court dates'}</Button></div>}
    {query.isPending ? <p role="status">Loading task deadlines…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message}</div> : <>
      {view === 'week' && <div className="firm-calendar-week-grid">{weekDates.map(date => {
        const key = calendarDateKey(date);
        const dayTasks = tasksForDate(date);
        return <section className={'firm-calendar-day ' + (key === todayKey ? 'today' : '')} key={key}>
          <button className="firm-calendar-day-heading" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}><span>{date.toLocaleDateString('en-AU', { weekday: 'short' })}</span><strong>{date.getDate()}</strong></button>
          <div className="firm-calendar-day-tasks">{eventsForDate(date).map(event => renderEvent(event, true))}{dayTasks.length ? dayTasks.slice(0, 5).map(task => renderTask(task, true)) : eventsForDate(date).length ? null : <span className="firm-calendar-empty">No deadlines</span>}{dayTasks.length > 5 && <button className="firm-calendar-more" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}>+{dayTasks.length - 5} more</button>}</div>
        </section>;
      })}</div>}
      {view === 'month' && <div className="firm-calendar-month-grid">{(weekStart === 'monday' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map(day => <div className="firm-calendar-weekday" key={day}>{day}</div>)}{monthDates.map(date => {
        const key = calendarDateKey(date);
        const dayTasks = tasksForDate(date);
        return <section className={'firm-calendar-month-day ' + (date.getMonth() !== cursor.getMonth() ? 'outside ' : '') + (key === todayKey ? 'today' : '')} key={key}>
          <button className="firm-calendar-month-date" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}>{date.getDate()}</button>
          {eventsForDate(date).slice(0, 2).map(event => renderEvent(event, true))}
          {dayTasks.slice(0, 3).map(task => renderTask(task, true))}
          {dayTasks.length > 3 && <button className="firm-calendar-more" onClick={() => { setSelectedDate(key); setCursor(date); setView('day'); }}>+{dayTasks.length - 3} more</button>}
        </section>;
      })}</div>}
      {view === 'day' && <section className="firm-calendar-agenda"><SectionHeading title={dateTitle(selectedDay)} subtitle={selectedDayTasks.length + ' deadline task' + (selectedDayTasks.length === 1 ? '' : 's')}/>{eventsForDate(selectedDay).map(event => renderEvent(event))}{selectedDayTasks.length ? selectedDayTasks.map(task => renderTask(task)) : eventsForDate(selectedDay).length ? null : <div className="empty-state"><Clock3 size={24}/><h2>No task deadlines on this day</h2><p>Tasks without due dates will not appear in the calendar.</p><Button size="sm" variant="outline" asChild><Link to="/tasks">Open task manager</Link></Button></div>}</section>}
      {view === 'agenda' && <section className="firm-calendar-agenda"><SectionHeading title="Monthly agenda" subtitle={rangeTasks.length + ' deadline tasks in this month'}/>{visibleCourtEvents.filter(event => { const d = gridDate(event.starts_at); return d.getMonth() === cursor.getMonth() && d.getFullYear() === cursor.getFullYear(); }).map(event => <div className="firm-calendar-agenda-item" key={event.id}><time>{dateTitle(gridDate(event.starts_at), { weekday: 'short', day: 'numeric', month: 'short' })}</time>{renderEvent(event)}</div>)}{rangeTasks.length ? <div className="firm-calendar-agenda-list">{rangeTasks.map(task => <div className="firm-calendar-agenda-item" key={task.id}><time>{dateTitle(gridDate(task.due_at ?? ''), { weekday: 'short', day: 'numeric', month: 'short' })}</time>{renderTask(task)}</div>)}</div> : <div className="empty-state"><Clock3 size={24}/><h2>No task deadlines this month</h2><p>Change the month or check the task manager for tasks without due dates.</p></div>}</section>}
      <div className="live-records-pagination" aria-live="polite"><span>Loaded {tasks.length} of {totalTasks} firm tasks · Calendar shows tasks with due dates{query.hasNextPage ? ' · more tasks available' : ''}</span>{query.hasNextPage && <Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load next 100 tasks'}</Button>}</div>
    </>}
    {showCreate && <Modal title="Add task deadline" onClose={() => !createMutation.isPending && setShowCreate(false)}>
      <form className="form-stack" onSubmit={event => { event.preventDefault(); createMutation.mutate(); }}>
        <label>Task title<input className="field" required maxLength={200} autoFocus value={newTitle} onChange={event => setNewTitle(event.target.value)} placeholder="e.g. Review client documents"/></label>
        <label>Related matter (optional)<select className="select-field" value={newMatterId} onChange={event => setNewMatterId(event.target.value)}><option value="">General firm task</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
        <label>Assign to<select className="select-field" value={newAssigneeId || userId || ''} onChange={event => setNewAssigneeId(event.target.value)}>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}</select></label>
        <label>Deadline ({zone})<input className="field" type="datetime-local" required value={newDueAt} onChange={event => setNewDueAt(event.target.value)}/></label>
        <p className="sample-note">This creates a real task deadline in LegalOS. It does not create a court event or calendar appointment.</p>
        <div className="heading-actions"><Button type="button" variant="outline" disabled={createMutation.isPending} onClick={() => setShowCreate(false)}>Cancel</Button><Button type="submit" disabled={createMutation.isPending || !members.length}>{createMutation.isPending ? 'Creating…' : 'Create deadline'}</Button></div>
      </form>
    </Modal>}
    {selectedTask && <Modal title={editingTask ? 'Edit task deadline' : selectedTask.title} onClose={() => { if (!updateMutation.isPending) { setSelectedTask(null); setEditingTask(false); } }}>
      {editingTask ? <form className="form-stack" onSubmit={event => { event.preventDefault(); if (!changedTask) updateMutation.mutate(); }}>
        {changedTask && <TaskChangeNotice onReload={() => { setSelectedTask(changedTask); setEditingTask(false); }}/>}
        <label>Task title<input className="field" required maxLength={200} value={editTitle} onChange={event => setEditTitle(event.target.value)}/></label>
        <label>Related matter<select className="select-field" value={editMatterId} onChange={event => setEditMatterId(event.target.value)}><option value="">General firm task</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
        <label>Assign to<select className="select-field" value={editAssigneeId} onChange={event => setEditAssigneeId(event.target.value)}><option value="">Unassigned</option>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}</select></label>
        <label>Deadline ({zone})<input className="field" type="datetime-local" value={editDueAt} onChange={event => setEditDueAt(event.target.value)}/></label>
        <div className="heading-actions"><Button type="button" variant="outline" disabled={updateMutation.isPending} onClick={() => setEditingTask(false)}>Cancel</Button><Button type="submit" disabled={updateMutation.isPending || !!changedTask}>{updateMutation.isPending ? 'Saving…' : 'Save changes'}</Button></div>
      </form> : <>
        <dl className="detail-list"><div><dt>Due</dt><dd>{selectedTask.due_at ? dateTitle(gridDate(selectedTask.due_at)) + ' · ' + taskTime(selectedTask.due_at) : 'No due date'}</dd></div><div><dt>Matter</dt><dd>{selectedTask.matter_id ? matterById.get(selectedTask.matter_id)?.title ?? 'Matter record unavailable' : 'General firm task'}</dd></div><div><dt>Assigned to</dt><dd>{selectedTask.assignee_id ? memberById.get(selectedTask.assignee_id)?.full_name ?? memberById.get(selectedTask.assignee_id)?.email ?? 'Assigned member' : 'Unassigned'}</dd></div><div><dt>Status</dt><dd><Status value={selectedTask.completed ? 'Completed' : isTaskOverdue(selectedTask) ? 'Overdue' : 'Open'}/></dd></div></dl>
        <div className="heading-actions"><Button size="sm" variant="outline" disabled={completionMutation.isPending} onClick={() => completionMutation.mutate(selectedTask)}>{selectedTask.completed ? <><Circle size={14}/> Reopen task</> : <><CheckCircle2 size={14}/> Mark complete</>}</Button><Button size="sm" variant="outline" onClick={startEditingTask}>Edit task</Button><Button size="sm" asChild><Link to="/tasks">Open task manager</Link></Button></div>
      </>}
    </Modal>}
  </>;
}
