import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Circle, ListTodo, Plus, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { createFirmTask, getFirmTaskWorkspace } from '@/lib/legalos/firm.functions';
import { setClientFollowUpCompleted } from '@/lib/legalos/crm.functions';
import { PageHeading, SectionHeading, Status } from './primitives';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';

type TaskRow = {
  id: string; matter_id: string | null; title: string; due_at: string | null;
  assignee_id: string | null; completed: boolean; created_at: string;
};
type MatterRow = { id: string; title: string; reference: string | null; client_id: string };
type MemberRow = { user_id: string; role: string; full_name: string | null; email: string | null };

function dueLabel(value: string | null) {
  if (!value) return 'No due date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No due date' : date.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
}
function isOverdue(value: string | null, completed: boolean) {
  return !!value && !completed && new Date(value).getTime() < Date.now();
}

export function TaskWorkspace() {
  const { firm, userId } = useFirm();
  const client = useQueryClient();
  const getTasks = useServerFn(getFirmTaskWorkspace);
  const setCompleted = useServerFn(setClientFollowUpCompleted);
  const [filter, setFilter] = useState<'open' | 'all' | 'completed'>('open');
  const [assignmentFilter, setAssignmentFilter] = useState<'everyone' | 'mine' | 'unassigned'>('everyone');
  const [dueFilter, setDueFilter] = useState<'all' | 'overdue' | 'next7' | 'no_date'>('all');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskMatter, setTaskMatter] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const createTask = useServerFn(createFirmTask);
  const firmId = firm?.id ?? '';
  const query = useQuery({
    queryKey: ['firm', firmId, 'task-workspace'],
    queryFn: () => getTasks({ data: { firmId } }),
    enabled: !!firmId,
  });
  const createMutation = useMutation({
    mutationFn: () => createTask({ data: { firmId, title: taskTitle, matterId: taskMatter, dueAt: taskDue ? new Date(taskDue).toISOString() : '', assigneeId: taskAssignee || userId || '' } }),
    onSuccess: async () => {
      setTaskTitle(''); setTaskMatter(''); setTaskDue(''); setTaskAssignee(''); setAdding(false);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
      ]);
      toast.success('Task created.');
    },
    onError: error => toast.error(error.message),
  });
  const mutation = useMutation({
    mutationFn: (task: TaskRow) => setCompleted({ data: { firmId, taskId: task.id, completed: !task.completed } }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        client.invalidateQueries({ queryKey: ['client-profile'] }),
      ]);
    },
    onError: error => toast.error(error.message),
  });
  const tasks = (query.data?.tasks ?? []) as TaskRow[];
  const matters = (query.data?.matters ?? []) as MatterRow[];
  const members = (query.data?.members ?? []) as MemberRow[];
  const memberById = useMemo(() => new Map(members.map(member => [member.user_id, member])), [members]);
  const matterById = useMemo(() => new Map(matters.map(matter => [matter.id, matter])), [matters]);
  const visible = tasks.filter(task => {
    const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
    const matchesFilter = filter === 'all' || (filter === 'open' ? !task.completed : task.completed);
    const matchesAssignment = assignmentFilter === 'everyone' || (assignmentFilter === 'mine' ? task.assignee_id === userId : !task.assignee_id);
    const dueTime = task.due_at ? new Date(task.due_at).getTime() : null;
    const now = Date.now();
    const matchesDue = dueFilter === 'all'
      || (dueFilter === 'overdue' && isOverdue(task.due_at, task.completed))
      || (dueFilter === 'next7' && !task.completed && dueTime !== null && dueTime >= now && dueTime <= now + 7 * 24 * 60 * 60 * 1000)
      || (dueFilter === 'no_date' && !task.due_at);
    const matchesSearch = [task.title, matter?.title ?? '', matter?.reference ?? '', task.id].join(' ').toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesAssignment && matchesDue && matchesSearch;
  });
  const openCount = tasks.filter(task => !task.completed).length;
  const overdueCount = tasks.filter(task => isOverdue(task.due_at, task.completed)).length;
  const dueSoonCount = tasks.filter(task => {
    if (task.completed || !task.due_at) return false;
    const due = new Date(task.due_at).getTime();
    return due >= Date.now() && due <= Date.now() + 7 * 24 * 60 * 60 * 1000;
  }).length;
  const exportTasks = () => {
    const cell = (value: unknown) => {
      const raw = String(value ?? '');
      const safe = /^[=+\\-@\\t\\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const rows = [
      ['Task', 'Matter', 'Assignee', 'Due date', 'Status'],
      ...visible.map(task => {
        const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
        const member = task.assignee_id ? memberById.get(task.assignee_id) : undefined;
        return [task.title, matter?.title ?? 'General firm task', member?.full_name ?? member?.email ?? 'Unassigned', task.due_at ?? '', task.completed ? 'Completed' : isOverdue(task.due_at, false) ? 'Overdue' : 'Open'];
      }),
    ];
    const csv = rows.map(row => row.map(cell).join(',')).join('\\r\\n');
    const url = URL.createObjectURL(new Blob(['\\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'legalos-tasks.csv'; link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${visible.length} visible tasks.`);
  };

  if (!firm) return <FirmOnboarding/>;

  return <>
    <PageHeading title="Tasks & follow-ups" subtitle={firm?.name ?? 'Your firm'} />
    <div className="stats-row">
      <div className="stat"><div className="stat-label">OPEN TASKS</div><div className="stat-number">{openCount}</div></div>
      <div className="stat"><div className="stat-label">OVERDUE</div><div className="stat-number">{overdueCount}</div></div>
      <div className="stat"><div className="stat-label">DUE IN 7 DAYS</div><div className="stat-number">{dueSoonCount}</div></div>
      <div className="stat"><div className="stat-label">COMPLETED</div><div className="stat-number">{tasks.length - openCount}</div></div>
    </div>
    <section className="mt-8">
      <SectionHeading title="Your firm’s work queue" subtitle="Create and track firm-wide or matter-specific follow-ups.">
        <Button size="sm" variant="outline" onClick={exportTasks} disabled={!visible.length}><Download size={14}/> Export CSV</Button>
        <Button size="sm" onClick={() => setAdding(value => !value)}><Plus size={14}/> New task</Button>
      </SectionHeading>
      {adding && <form className="form-stack mb-5" onSubmit={event => { event.preventDefault(); createMutation.mutate(); }}>
        <label>Task description<input className="field" required maxLength={200} autoFocus placeholder="e.g. Call client to confirm instructions" value={taskTitle} onChange={event => setTaskTitle(event.target.value)}/></label>
        <label>Related matter (optional)<select className="select-field" value={taskMatter} onChange={event => setTaskMatter(event.target.value)}><option value="">General firm task</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
        <label>Assign to<select className="select-field" value={taskAssignee || userId || ''} onChange={event => setTaskAssignee(event.target.value)}>
          {members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}
        </select></label>
        <label>Due date and time (optional)<input className="field" type="datetime-local" value={taskDue} onChange={event => setTaskDue(event.target.value)}/></label>
        <p className="sample-note">Tasks can be assigned to any active member of this firm. Matter-specific tasks can also be created from a client profile.</p>
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" disabled={createMutation.isPending}>{createMutation.isPending ? 'Creating…' : 'Create task'}</Button></div>
      </form>}
      <div className="filter-bar">
        <input className="field" aria-label="Search tasks" placeholder="Search tasks or matters…" value={search} onChange={event => setSearch(event.target.value)} />
        <select className="select-field" aria-label="Task status" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
          <option value="open">Open tasks</option><option value="all">All tasks</option><option value="completed">Completed</option>
        </select>
        <select className="select-field" aria-label="Task assignment" value={assignmentFilter} onChange={event => setAssignmentFilter(event.target.value as typeof assignmentFilter)}>
          <option value="everyone">Everyone</option><option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option>
        </select>
        <select className="select-field" aria-label="Filter by due date" value={dueFilter} onChange={event => setDueFilter(event.target.value as typeof dueFilter)}>
          <option value="all">Any due date</option><option value="overdue">Overdue</option><option value="next7">Due in 7 days</option><option value="no_date">No due date</option>
        </select>
      </div>
      {query.isPending ? <p role="status">Loading tasks…</p> : query.error ? <p role="alert">{query.error.message}</p> : visible.length ? <div className="task-list">
        {visible.map(task => {
          const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
          const overdue = isOverdue(task.due_at, task.completed);
          return <article className={`task-item ${task.completed ? 'completed' : ''}`} key={task.id}>
            <Button variant="ghost" size="icon" aria-label={task.completed ? 'Reopen task' : 'Complete task'} disabled={mutation.isPending} onClick={() => mutation.mutate(task)}>
              {task.completed ? <CheckCircle2 size={18}/> : <Circle size={18}/>}
            </Button>
            <div className="min-w-0 flex-1">
              <h3>{task.title}</h3>
              <p>{matter ? `${matter.reference ? matter.reference + ' · ' : ''}${matter.title}` : 'General firm task'} · {task.assignee_id === userId ? 'Assigned to you' : task.assignee_id ? 'Assigned to ' + (memberById.get(task.assignee_id)?.full_name || memberById.get(task.assignee_id)?.email || 'a firm member') : 'Unassigned'}</p>
              <small className={overdue ? 'text-destructive font-medium' : 'muted-copy'}>{overdue ? 'Overdue · ' : ''}{dueLabel(task.due_at)}</small>
            </div>
            <Status value={task.completed ? 'Completed' : overdue ? 'Overdue' : 'Open'}/>
          </article>;
        })}
      </div> : <div className="empty-state"><ListTodo className="mx-auto"/><h2>{search ? 'No matching tasks' : filter === 'completed' ? 'No completed tasks' : 'No tasks here yet'}</h2><p>Create a general task here or add a matter-specific follow-up from a client profile.</p></div>}
    </section>
    <p className="sample-note mt-6">Completing a task updates the firm’s live task record. Create and assign new tasks from the relevant client matter.</p>
  </>;
}
