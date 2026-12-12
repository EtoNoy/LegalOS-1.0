import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Circle, ListTodo } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getFirmTaskWorkspace } from '@/lib/legalos/firm.functions';
import { setClientFollowUpCompleted } from '@/lib/legalos/crm.functions';
import { pageHead } from '@/lib/legalos/data';
import { PageHeading, SectionHeading, Status } from './primitives';
import { useFirm } from './firm-context';

type TaskRow = {
  id: string; matter_id: string | null; title: string; due_at: string | null;
  assignee_id: string | null; completed: boolean; created_at: string;
};
type MatterRow = { id: string; title: string; reference: string | null; client_id: string };

function dueLabel(value: string | null) {
  if (!value) return 'No due date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No due date' : date.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
}
function isOverdue(value: string | null, completed: boolean) {
  return !!value && !completed && new Date(value).getTime() < Date.now();
}

export function TaskWorkspace() {
  const { firm } = useFirm();
  const client = useQueryClient();
  const getTasks = useServerFn(getFirmTaskWorkspace);
  const setCompleted = useServerFn(setClientFollowUpCompleted);
  const [filter, setFilter] = useState<'open' | 'all' | 'completed'>('open');
  const [search, setSearch] = useState('');
  const firmId = firm?.id ?? '';
  const query = useQuery({
    queryKey: ['firm', firmId, 'task-workspace'],
    queryFn: () => getTasks({ data: { firmId } }),
    enabled: !!firmId,
  });
  const mutation = useMutation({
    mutationFn: (task: TaskRow) => setCompleted({ data: { firmId, taskId: task.id, completed: !task.completed } }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }); await client.invalidateQueries({ queryKey: ['client-profile'] }); },
    onError: error => toast.error(error.message),
  });
  const tasks = (query.data?.tasks ?? []) as TaskRow[];
  const matters = (query.data?.matters ?? []) as MatterRow[];
  const matterById = useMemo(() => new Map(matters.map(matter => [matter.id, matter])), [matters]);
  const visible = tasks.filter(task => {
    const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
    const matchesFilter = filter === 'all' || (filter === 'open' ? !task.completed : task.completed);
    const matchesSearch = [task.title, matter?.title ?? '', matter?.reference ?? '', task.id].join(' ').toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });
  const openCount = tasks.filter(task => !task.completed).length;
  const overdueCount = tasks.filter(task => isOverdue(task.due_at, task.completed)).length;

  return <>
    <PageHeading title="Tasks & follow-ups" subtitle={firm?.name ?? 'Your firm'} />
    <div className="stats-row">
      <div className="stat"><div className="stat-label">OPEN TASKS</div><div className="stat-number">{openCount}</div></div>
      <div className="stat"><div className="stat-label">OVERDUE</div><div className="stat-number">{overdueCount}</div></div>
      <div className="stat"><div className="stat-label">COMPLETED</div><div className="stat-number">{tasks.length - openCount}</div></div>
    </div>
    <section className="mt-8">
      <SectionHeading title="Your firm’s work queue" subtitle="Tasks created from client and matter profiles." />
      <div className="filter-bar">
        <input className="field" aria-label="Search tasks" placeholder="Search tasks or matters…" value={search} onChange={event => setSearch(event.target.value)} />
        <select className="select-field" aria-label="Task status" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
          <option value="open">Open tasks</option><option value="all">All tasks</option><option value="completed">Completed</option>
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
              <p>{matter ? `${matter.reference ? matter.reference + ' · ' : ''}${matter.title}` : 'General firm task'} · {task.assignee_id ? 'Assigned to a firm member' : 'Unassigned'}</p>
              <small className={overdue ? 'text-destructive font-medium' : 'muted-copy'}>{overdue ? 'Overdue · ' : ''}{dueLabel(task.due_at)}</small>
            </div>
            <Status value={task.completed ? 'Completed' : overdue ? 'Overdue' : 'Open'}/>
          </article>;
        })}
      </div> : <div className="empty-state"><ListTodo className="mx-auto"/><h2>{search ? 'No matching tasks' : filter === 'completed' ? 'No completed tasks' : 'No tasks here yet'}</h2><p>Create follow-ups from a client’s matter profile and they will appear here.</p></div>}
    </section>
    <p className="sample-note mt-6">Completing a task updates the firm’s live task record. Create and assign new tasks from the relevant client matter.</p>
  </>;
}
