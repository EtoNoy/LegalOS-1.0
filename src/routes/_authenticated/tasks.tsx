import { createFileRoute } from '@tanstack/react-router';
import { TaskWorkspace } from '@/components/legalos/task-workspace';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/tasks')({
  head: () => pageHead('Tasks & follow-ups', 'Manage open firm tasks, deadlines and client follow-ups.'),
  component: TaskWorkspace,
});
