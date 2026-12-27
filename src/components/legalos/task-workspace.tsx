import { getAccessibleTask } from '@/lib/legalos/crm.functions';
import { PracticeReview } from './practice-review';
import { useScheduleZone } from './schedule-zone';
import { dateKeyAt, deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { useTaskClock } from '@/hooks/use-task-clock';
import { TaskChangeNotice } from './task-change-notice';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Circle, ListTodo, Plus, Download, Pencil, ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { createFirmDocumentVersionDownloadUrl, createFirmTask, createFirmTasksBatch, getFirmTaskWorkspace, updateFirmTask } from '@/lib/legalos/firm.functions';
import { setClientFollowUpCompleted } from '@/lib/legalos/crm.functions';
import { PageHeading, SectionHeading, Status } from './primitives';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { useGlobalSearchRequest } from './global-search-context';
import { getTaskCountWindow, getTaskCounts, isTaskOverdue, matchesTaskFilters, sortTasksByPriority } from '@/lib/legalos/task-utils';
import { buildCrmCsv } from '@/lib/legalos/crm-utils';
import { getTaskTemplateDueDate, taskWorkflowTemplates } from '@/lib/legalos/task-templates';

type TaskRow = {
  evidence?: { version: string; number: number; page: number | null; ordinal: number; current: boolean } | null;
  id: string; matter_id: string | null; enquiry_id: string | null; enquiry_name?: string | null; title: string; due_at: string | null;
  assignee_id: string | null; completed: boolean; completed_at: string | null; created_at: string; updated_at: string;
};
type MatterRow = { id: string; title: string; reference: string | null; client_id: string };
type MemberRow = { user_id: string; role: string; full_name: string | null; email: string | null };

function dueLabel(value: string | null, zone: string) {
  if (!value) return 'No due date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Invalid due date' : date.toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
}

export function TaskWorkspace() {
  const [editingTask, setEditingTask] = useState<TaskRow | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const zone = useScheduleZone(!!editingTask || templateOpen);
  const { firm, userId } = useFirm();
  const { request: searchRequest, clearRequest: clearSearchRequest } = useGlobalSearchRequest();
  const client = useQueryClient();
  const downloadEvidence = useServerFn(createFirmDocumentVersionDownloadUrl);
  const getTask = useServerFn(getAccessibleTask);
  const getTasks = useServerFn(getFirmTaskWorkspace);
  const setCompleted = useServerFn(setClientFollowUpCompleted);
  const [filter, setFilter] = useState<'open' | 'all' | 'completed'>('open');
  const [assignmentFilter, setAssignmentFilter] = useState<'everyone' | 'mine' | 'unassigned'>('everyone');
  const [dueFilter, setDueFilter] = useState<'all' | 'overdue' | 'today' | 'next7' | 'no_date'>('all');
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [bulkAssigneeId, setBulkAssigneeId] = useState('__unset__');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskMatter, setTaskMatter] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const draftZone = useScheduleZone(!!taskDue);
  const [taskAssignee, setTaskAssignee] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editMatter, setEditMatter] = useState('');
  const [editDue, setEditDue] = useState('');
  const [editAssignee, setEditAssignee] = useState('');
  const [templateId, setTemplateId] = useState(taskWorkflowTemplates[0]?.id ?? '');
  const [selectedTemplateTaskTitles, setSelectedTemplateTaskTitles] = useState<string[]>(() => taskWorkflowTemplates[0]?.tasks.map(task => task.title) ?? []);
  const [templateMatter, setTemplateMatter] = useState('');
  const [templateAssignee, setTemplateAssignee] = useState('');
  const [templateStartDate, setTemplateStartDate] = useState(() => dateKeyAt(Date.now(), zone));
  const createTask = useServerFn(createFirmTask);
  const createTasksBatch = useServerFn(createFirmTasksBatch);
  const saveTask = useServerFn(updateFirmTask);
  const firmId = firm?.id ?? '';
  const { now: clockTime, todayStart } = useTaskClock(zone);
  const bounds = getTaskCountWindow(new Date(clockTime), zone);
  const query = useInfiniteQuery({
    queryKey: ['firm', firmId, 'task-workspace', todayStart, zone],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getTasks({ data: { firmId, offset: pageParam, limit: 100, ...getTaskCountWindow(new Date(), zone) } }),
    getNextPageParam: (lastPage, pages) => lastPage.tasks.length === 100 ? pages.length * 100 : undefined,
    enabled: !!firmId,
  });
  const createMutation = useMutation({
    mutationFn: () => createTask({ data: { firmId, title: taskTitle, matterId: taskMatter, dueAt: deadlineInstant(taskDue, draftZone), assigneeId: taskAssignee || userId || '' } }),
    onSuccess: async () => {
      setTaskTitle(''); setTaskMatter(''); setTaskDue(''); setTaskAssignee(''); setAdding(false);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
      ]);
      toast.success('Task created.');
    },
    onError: error => toast.error(error.message),
  });
  const mutation = useMutation({
    mutationFn: (task: TaskRow) => setCompleted({ data: { firmId, taskId: task.id, expectedUpdatedAt: task.updated_at, completed: !task.completed } }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        client.invalidateQueries({ queryKey: ['crm', firmId] }),
      ]);
    },
    onError: error => {
      toast.error(error.message);
      void query.refetch();
    },
  });
  const editMutation = useMutation({
    mutationFn: () => {
      if (!editingTask) throw new Error('Choose a task to edit.');
      return saveTask({ data: {
        firmId, taskId: editingTask.id, action: 'edit', expectedUpdatedAt: editingTask.updated_at, title: editTitle, matterId: editMatter,
        dueAt: deadlineInstant(editDue, zone, editingTask.due_at), assigneeId: editAssignee,
      } });
    },
    onSuccess: async () => {
      setEditingTask(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        client.invalidateQueries({ queryKey: ['crm', firmId] }),
      ]);
      toast.success('Task updated.');
    },
    onError: error => {
      toast.error(error.message);
      void query.refetch();
    },
  });
  const applyTemplateMutation = useMutation({
    mutationFn: async () => {
      const template = taskWorkflowTemplates.find(item => item.id === templateId);
      if (!template) throw new Error('Choose a checklist template.');
      if (!templateMatter) throw new Error('Choose the matter for this checklist.');
      if (!templateStartDate) throw new Error('Choose a start date.');
      const tasksToCreate = template.tasks.filter(item => selectedTemplateTaskTitles.includes(item.title));
      if (!tasksToCreate.length) throw new Error('Select at least one checklist task.');
      const result = await createTasksBatch({ data: {
        firmId,
        matterId: templateMatter,
        assigneeId: templateAssignee || userId || '',
        tasks: tasksToCreate.map(item => ({
          title: item.title,
          dueAt: getTaskTemplateDueDate(templateStartDate, item.dueDays, zone),
        })),
      } });
      return { created: result.created, templateTitle: template.title };
    },
    onSuccess: async result => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        client.invalidateQueries({ queryKey: ['crm', firmId] }),
      ]);
      setTemplateOpen(false);
      toast.success(`Created ${result.created} tasks from ${result.templateTitle}.`);
    },
    onError: error => toast.error(error.message),
  });
  const openTaskEditor = useCallback((task: TaskRow) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditMatter(task.matter_id ?? '');
    setEditDue(wallInput(task.due_at, zone));
    setEditAssignee(task.assignee_id ?? '');
    setAdding(false);
  }, [zone]);
  const tasks = useMemo(() => (query.data?.pages.flatMap(page => page.tasks) ?? []) as TaskRow[], [query.data]);
  const bulkCompleteMutation = useMutation({
    mutationFn: async () => {
      const selected = visible.filter(task => selectedTaskIds.includes(task.id) && !task.completed);
      if (!selected.length) throw new Error('Select at least one open task.');
      const results: PromiseSettledResult<unknown>[] = [];
      for (let index = 0; index < selected.length; index += 10) {
        results.push(...await Promise.allSettled(selected.slice(index, index + 10).map(task =>
          setCompleted({ data: { firmId, taskId: task.id, expectedUpdatedAt: task.updated_at, completed: true } }),
        )));
      }
      return {
        completed: results.filter(result => result.status === 'fulfilled').length,
        failed: results.filter(result => result.status === 'rejected').length,
        failedTaskIds: selected.filter((_task, index) => results[index]?.status === 'rejected').map(task => task.id),
      };
    },
    onSuccess: async result => {
      setSelectedTaskIds(result.failedTaskIds);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        client.invalidateQueries({ queryKey: ['crm', firmId] }),
      ]);
      if (result.failed) toast.error(`Completed ${result.completed} tasks; ${result.failed} could not be completed. Review the queue and retry.`);
      else toast.success(`Completed ${result.completed} selected tasks.`);
    },
    onError: error => toast.error(error.message),
  });
  const bulkAssignMutation = useMutation({
    mutationFn: async () => {
      if (bulkAssigneeId === '__unset__') throw new Error('Choose an assignee or select Unassigned.');
      const selected = visible.filter(task => selectedTaskIds.includes(task.id) && !task.completed);
      if (!selected.length) throw new Error('Select at least one open task.');
      const results: PromiseSettledResult<unknown>[] = [];
      for (let index = 0; index < selected.length; index += 10) {
        const batch = selected.slice(index, index + 10);
        results.push(...await Promise.allSettled(batch.map(task => saveTask({ data: {
          firmId, taskId: task.id, action: 'assign',
          expectedUpdatedAt: task.updated_at, assigneeId: bulkAssigneeId,
        } }))));
      }
      return {
        assigned: results.filter(result => result.status === 'fulfilled').length,
        failed: results.filter(result => result.status === 'rejected').length,
        failedTaskIds: selected.filter((_task, index) => results[index]?.status === 'rejected').map(task => task.id),
      };
    },
    onSuccess: async result => {
      setSelectedTaskIds(result.failedTaskIds);
      if (!result.failed) setBulkAssigneeId('__unset__');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['firm', firmId, 'task-workspace'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'calendar-task-deadlines'] }),
        client.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
        client.invalidateQueries({ queryKey: ['crm', firmId] }),
      ]);
      if (result.failed) toast.error(`Reassigned ${result.assigned} tasks; ${result.failed} could not be reassigned. Review the queue and retry.`);
      else toast.success(`Reassigned ${result.assigned} selected tasks.`);
    },
    onError: error => toast.error(error.message),
  });
  const latestTask = editingTask ? tasks.find(task => task.id === editingTask.id) : undefined;
  const changedTask = latestTask && latestTask.updated_at !== editingTask?.updated_at ? latestTask : undefined;
  const totalTasks = query.data?.pages[0]?.totalTasks ?? 0;
  const matters = useMemo(() => (query.data?.pages[0]?.matters ?? []) as MatterRow[], [query.data]);
  const selectedTemplate = taskWorkflowTemplates.find(template => template.id === templateId);
  const members = useMemo(() => (query.data?.pages[0]?.members ?? []) as MemberRow[], [query.data]);
  const requestedId = searchRequest?.destination === 'tasks' ? searchRequest.id : null;
  const requested = useQuery({
    queryKey: ['firm', firmId, 'tasks-by-id', requestedId],
    queryFn: () => getTask({ data: { firmId, id: requestedId! } }),
    enabled: !!firmId && !!requestedId,
    gcTime: 0,
  });
  useEffect(() => {
    if (!requestedId || requested.isPending || requested.isFetching) return;
    if (requested.isError || !requested.data) toast.error('Unable to open this record.');
    else openTaskEditor(requested.data);
    clearSearchRequest();
  }, [requestedId, requested.isPending, requested.isFetching, requested.isError, requested.data, clearSearchRequest, openTaskEditor]);
  const memberById = useMemo(() => new Map(members.map(member => [member.user_id, member])), [members]);
  const matterById = useMemo(() => new Map(matters.map(matter => [matter.id, matter])), [matters]);
  const now = clockTime;
  const visible = sortTasksByPriority(tasks.filter(task => {
    const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
    return matchesTaskFilters(task, {
      status: filter,
      assignment: assignmentFilter,
      due: dueFilter,
      search,
      searchContext: [matter?.title ?? '', matter?.reference ?? '', task.enquiry_name ?? '', task.id].join(' '),
    }, userId, now, bounds);
  }), now);
  const visibleOpenTaskIds = visible.filter(task => !task.completed).map(task => task.id);
  const selectedOpenTaskCount = visibleOpenTaskIds.filter(id => selectedTaskIds.includes(id)).length;
  const allVisibleOpenTasksSelected = visibleOpenTaskIds.length > 0 && selectedOpenTaskCount === visibleOpenTaskIds.length;
  const toggleVisibleTaskSelection = () => setSelectedTaskIds(current => allVisibleOpenTasksSelected
    ? current.filter(id => !visibleOpenTaskIds.includes(id))
    : [...new Set([...current, ...visibleOpenTaskIds])]);
  useEffect(() => { setSelectedTaskIds([]); }, [filter, assignmentFilter, dueFilter, search]);
  const loadedTaskCounts = getTaskCounts(tasks, now, bounds);
  // Once every page is loaded the local clock can update overdue counts
  // between server refreshes without another database request.
  const firmTaskCounts = tasks.length === totalTasks ? loadedTaskCounts : query.data?.pages[0]?.counts;
  const openCount = firmTaskCounts?.open ?? loadedTaskCounts.open;
  const overdueCount = firmTaskCounts?.overdue ?? loadedTaskCounts.overdue;
  const dueTodayCount = firmTaskCounts?.dueToday ?? loadedTaskCounts.dueToday;
  const dueSoonCount = firmTaskCounts?.dueSoon ?? loadedTaskCounts.dueSoon;
  const completedCount = firmTaskCounts?.completed ?? loadedTaskCounts.completed;
  const exportTasks = () => {
    const rows = visible.map(task => {
      const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
      const member = task.assignee_id ? memberById.get(task.assignee_id) : undefined;
      const overdue = isTaskOverdue(task, now);
      return [task.title, matter?.title ?? 'General firm task', task.enquiry_name ?? '', member?.full_name ?? member?.email ?? 'Unassigned', task.due_at ?? '', task.completed ? 'Completed' : overdue ? 'Overdue' : 'Open', task.completed_at ?? ''];
    });
    const csv = buildCrmCsv(['Task', 'Matter', 'Enquiry', 'Assignee', 'Due date', 'Status', 'Completed at'], rows);
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'legalos-tasks.csv'; link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${visible.length} visible tasks.`);
  };

  if (!firm) return <FirmOnboarding/>;

  return <>
    <PageHeading eyebrow="WORK QUEUE" title="Tasks" subtitle={`Times in ${zone}`} />
    <PracticeReview key={[firmId,userId,zone].join("-")} firmId={firmId} zone={zone}/>
    <div className="stats-row task-stats-row">
      <div className="stat"><div className="stat-label">OPEN TASKS</div><div className="stat-number">{openCount}</div></div>
      <div className="stat"><div className="stat-label">OVERDUE</div><div className="stat-number">{overdueCount}</div></div>
      <div className="stat"><div className="stat-label">DUE TODAY</div><div className="stat-number">{dueTodayCount}</div></div>
      <div className="stat"><div className="stat-label">DUE IN 7 DAYS</div><div className="stat-number">{dueSoonCount}</div></div>
      <div className="stat"><div className="stat-label">COMPLETED</div><div className="stat-number">{completedCount}</div></div>
    </div>
    <section className="mt-8">
      <SectionHeading title="Task queue">
        <Button size="sm" variant="outline" onClick={exportTasks} disabled={!visible.length}><Download size={14}/> Export CSV</Button>
        <Button size="sm" variant="outline" onClick={() => { setTemplateMatter(matters[0]?.id ?? ''); setTemplateAssignee(userId ?? ''); setTemplateStartDate(dateKeyAt(Date.now(), zone)); setTemplateOpen(true); }}><ClipboardList size={14}/> Use checklist</Button>
        <Button size="sm" onClick={() => { setEditingTask(null); setAdding(value => !value); }}><Plus size={14}/> New task</Button>
      </SectionHeading>
      {adding && <form className="form-stack mb-5" onSubmit={event => { event.preventDefault(); createMutation.mutate(); }}>
        <label>Task description<input className="field" required maxLength={200} autoFocus placeholder="e.g. Call client to confirm instructions" value={taskTitle} onChange={event => setTaskTitle(event.target.value)}/></label>
        <label>Related matter (optional)<select className="select-field" value={taskMatter} onChange={event => setTaskMatter(event.target.value)}><option value="">General firm task</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
        <label>Assign to<select className="select-field" value={taskAssignee || userId || ''} onChange={event => setTaskAssignee(event.target.value)}>
          {members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}
        </select></label>
        <label>Due date and time (optional, {draftZone})<input className="field" type="datetime-local" value={taskDue} onChange={event => setTaskDue(event.target.value)}/></label>
        
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" disabled={createMutation.isPending}>{createMutation.isPending ? 'Creating…' : 'Create task'}</Button></div>
      </form>}
      {editingTask && <form className="form-stack mb-5" onSubmit={event => { event.preventDefault(); if (!changedTask) editMutation.mutate(); }}>
        <h3>Edit task</h3>
        {changedTask && <TaskChangeNotice onReload={() => openTaskEditor(changedTask)}/>}
        <label>Task description<input className="field" required maxLength={200} value={editTitle} onChange={event => setEditTitle(event.target.value)}/></label>
        <label>Related matter (optional)<select className="select-field" value={editMatter} onChange={event => setEditMatter(event.target.value)}><option value="">General firm task</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
        <label>Assign to<select className="select-field" value={editAssignee} onChange={event => setEditAssignee(event.target.value)}><option value="">Unassigned</option>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}</select></label>
        <label>Due date and time (optional, {zone})<input className="field" type="datetime-local" value={editDue} onChange={event => setEditDue(event.target.value)}/></label>
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setEditingTask(null)}>Cancel</Button><Button type="submit" disabled={editMutation.isPending || !!changedTask}>{editMutation.isPending ? 'Saving…' : 'Save changes'}</Button></div>
      </form>}
      {templateOpen && <div className="overlay" onClick={() => !applyTemplateMutation.isPending && setTemplateOpen(false)}>
        <div className="dialog-panel dialog-wide task-template-dialog" role="dialog" aria-modal="true" aria-label="Apply a task checklist" onClick={event => event.stopPropagation()}>
          <div className="dialog-header"><h2>Start from a checklist</h2><Button size="icon" variant="ghost" disabled={applyTemplateMutation.isPending} onClick={() => setTemplateOpen(false)} aria-label="Close">×</Button></div>
          <p className="sample-note">These are administrative starter checklists, not legal advice or complete matter procedures. Review and adapt each checklist to your firm's process before applying it.</p>
          <form className="form-stack" onSubmit={event => { event.preventDefault(); applyTemplateMutation.mutate(); }}>
            <label>Checklist template<select className="select-field" value={templateId} onChange={event => { const nextId = event.target.value; setTemplateId(nextId); setSelectedTemplateTaskTitles(taskWorkflowTemplates.find(template => template.id === nextId)?.tasks.map(task => task.title) ?? []); }}>{taskWorkflowTemplates.map(template => <option key={template.id} value={template.id}>{template.title}</option>)}</select></label>
            <label>Related matter<select required className="select-field" value={templateMatter} onChange={event => setTemplateMatter(event.target.value)}><option value="">Choose a matter</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
            {!matters.length && <p className="sample-note">Create a matter before applying a checklist. You can still create individual general tasks without a matter.</p>}
            <label>Assign all tasks to<select className="select-field" value={templateAssignee || userId || ''} onChange={event => setTemplateAssignee(event.target.value)}>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'} · {member.role}</option>)}</select></label>
            <label>Checklist start date<input required className="field" type="date" value={templateStartDate} onChange={event => setTemplateStartDate(event.target.value)}/></label>
            <div className="task-template-preview">
              <div><strong>{selectedTemplate?.title ?? 'Checklist preview'}</strong><span>{selectedTemplate?.description}</span></div>
              <div className="task-template-selection-tools"><span>Choose which tasks to include</span><div><Button type="button" size="sm" variant="ghost" onClick={() => setSelectedTemplateTaskTitles(selectedTemplate?.tasks.map(item => item.title) ?? [])}>Select all</Button><Button type="button" size="sm" variant="ghost" onClick={() => setSelectedTemplateTaskTitles([])}>Clear</Button></div></div>
              <ol>{selectedTemplate?.tasks.map(item => <li key={item.title}><label><input type="checkbox" checked={selectedTemplateTaskTitles.includes(item.title)} onChange={event => setSelectedTemplateTaskTitles(current => event.target.checked ? [...current, item.title] : current.filter(title => title !== item.title))}/><span>{item.title}</span></label><small>{item.dueDays === 0 ? 'Due on start date' : `Due ${item.dueDays} ${item.dueDays === 1 ? 'day' : 'days'} after start`}</small></li>)}</ol>
              <p>{selectedTemplateTaskTitles.length} of {selectedTemplate?.tasks.length ?? 0} tasks selected. Selected tasks will be assigned to the chosen matter and firm member.</p>
            </div>
            <div className="heading-actions"><Button type="button" variant="outline" disabled={applyTemplateMutation.isPending} onClick={() => setTemplateOpen(false)}>Cancel</Button><Button type="submit" disabled={applyTemplateMutation.isPending || !matters.length || !selectedTemplate || selectedTemplateTaskTitles.length === 0}>{applyTemplateMutation.isPending ? 'Creating tasks…' : `Create ${selectedTemplateTaskTitles.length} tasks`}</Button></div>
          </form>
        </div>
      </div>}
      <div className="filter-bar">
        <input className="field" aria-label="Search tasks" placeholder="Search tasks or matters…" value={search} onChange={event => setSearch(event.target.value)} />
        <select className="select-field" aria-label="Task status" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
          <option value="open">Open tasks</option><option value="all">All tasks</option><option value="completed">Completed</option>
        </select>
        <select className="select-field" aria-label="Task assignment" value={assignmentFilter} onChange={event => setAssignmentFilter(event.target.value as typeof assignmentFilter)}>
          <option value="everyone">Everyone</option><option value="mine">Assigned to me</option><option value="unassigned">Unassigned</option>
        </select>
        <select className="select-field" aria-label="Filter by due date" value={dueFilter} onChange={event => setDueFilter(event.target.value as typeof dueFilter)}>
          <option value="all">Any due date</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="next7">Due in 7 days</option><option value="no_date">No due date</option>
        </select>
      </div>
      {visibleOpenTaskIds.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border px-3 py-2 mb-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allVisibleOpenTasksSelected} disabled={bulkCompleteMutation.isPending || bulkAssignMutation.isPending} onChange={toggleVisibleTaskSelection} aria-label="Select all visible open tasks"/> Select open tasks shown ({selectedOpenTaskCount}/{visibleOpenTaskIds.length})</label>
        {selectedOpenTaskCount > 0 && <div className="heading-actions">
          <select className="select-field" aria-label="Assign selected tasks to" value={bulkAssigneeId} onChange={event => setBulkAssigneeId(event.target.value)} disabled={bulkAssignMutation.isPending || bulkCompleteMutation.isPending}>
            <option value="__unset__">Choose assignee…</option><option value="">Unassigned</option>
            {members.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'}</option>)}
          </select>
          <Button size="sm" variant="outline" onClick={() => bulkAssignMutation.mutate()} disabled={bulkAssignMutation.isPending || bulkCompleteMutation.isPending || bulkAssigneeId === '__unset__'}>{bulkAssignMutation.isPending ? 'Assigning…' : `Assign selected (${selectedOpenTaskCount})`}</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelectedTaskIds([])} disabled={bulkCompleteMutation.isPending || bulkAssignMutation.isPending}>Clear selection</Button>
          <Button size="sm" onClick={() => bulkCompleteMutation.mutate()} disabled={bulkCompleteMutation.isPending || bulkAssignMutation.isPending}>{bulkCompleteMutation.isPending ? 'Completing…' : `Complete selected (${selectedOpenTaskCount})`}</Button>
        </div>}
      </div>}
      {query.isPending ? <p role="status">Loading tasks…</p> : query.error ? <p role="alert">{query.error.message}</p> : visible.length ? <div className="task-list">
        {visible.map(task => {
          const matter = task.matter_id ? matterById.get(task.matter_id) : undefined;
          const overdue = isTaskOverdue(task, now);
          return <article className={`task-item ${task.completed ? 'completed' : ''}`} key={task.id}>
            <input type="checkbox" aria-label={`Select task: ${task.title}`} checked={selectedTaskIds.includes(task.id)} disabled={task.completed || bulkCompleteMutation.isPending || bulkAssignMutation.isPending} onChange={event => setSelectedTaskIds(current => event.target.checked ? [...new Set([...current, task.id])] : current.filter(id => id !== task.id))}/>
            <Button variant="ghost" size="icon" aria-label={task.completed ? 'Reopen task' : 'Complete task'} disabled={mutation.isPending || bulkCompleteMutation.isPending || bulkAssignMutation.isPending} onClick={() => { setSelectedTaskIds(current => current.filter(id => id !== task.id)); mutation.mutate(task); }}>
              {task.completed ? <CheckCircle2 size={18}/> : <Circle size={18}/>}
            </Button>
            <div className="min-w-0 flex-1">
              <h3>{task.title}</h3>
              {task.evidence && <button className="text-link" onClick={async () => {
                try {
                  const { signedUrl } = await downloadEvidence({ data: { firmId, versionId: task.evidence!.version } });
                  const a = document.createElement('a');
                  a.href = signedUrl; a.rel = 'noreferrer'; a.click();
                } catch { toast.error('Source unavailable. Check document access.'); }
              }}>Open evidence · v{task.evidence.number} · {task.evidence.page ? 'Page ' + task.evidence.page : 'Excerpt ' + task.evidence.ordinal}{!task.evidence.current && ' · Check for updates'}</button>}
              <p>{matter ? `${matter.reference ? matter.reference + ' · ' : ''}${matter.title}` : 'General firm task'}{task.enquiry_name ? ` · Enquiry: ${task.enquiry_name}` : ''} · {task.assignee_id === userId ? 'Assigned to you' : task.assignee_id ? 'Assigned to ' + (memberById.get(task.assignee_id)?.full_name || memberById.get(task.assignee_id)?.email || 'a firm member') : 'Unassigned'}</p>
              <small className={overdue ? 'text-destructive font-medium' : 'muted-copy'}>{task.completed ? (task.completed_at ? 'Completed ' + dueLabel(task.completed_at, zone) : 'Completed · date not recorded') : overdue ? 'Overdue · ' + dueLabel(task.due_at, zone) : dueLabel(task.due_at, zone)}</small>
            </div>
            <Button variant="ghost" size="icon" aria-label={`Edit task: ${task.title}`} onClick={() => openTaskEditor(task)}><Pencil size={16}/></Button>
            <Status value={task.completed ? 'Completed' : overdue ? 'Overdue' : 'Open'}/>
          </article>;
        })}
      </div> : <div className="empty-state"><ListTodo className="mx-auto"/><h2>{search ? 'No matching tasks' : filter === 'completed' ? 'No completed tasks' : 'No tasks here yet'}</h2></div>}
      {query.hasNextPage && <div className="live-records-pagination" aria-live="polite"><span>Loaded {tasks.length} of {totalTasks} tasks. Search and filters apply to loaded tasks; summary cards show firm-wide totals.</span><Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load next 100 tasks'}</Button></div>}
    </section>
    
  </>;
}
