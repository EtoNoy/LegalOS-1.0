import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/task-workspace.tsx'), 'utf8');
const completion = readFileSync(resolve(process.cwd(), 'src/lib/legalos/crm.functions.ts'), 'utf8');
const bulkStart = workspace.indexOf('const bulkCompleteMutation');
const bulkEnd = workspace.indexOf('const totalTasks', bulkStart);
const bulkMutation = workspace.slice(bulkStart, bulkEnd);
const assignmentStart = workspace.indexOf('const bulkAssignMutation');
const assignmentEnd = workspace.indexOf('const totalTasks', assignmentStart);
const assignmentMutation = workspace.slice(assignmentStart, assignmentEnd);

describe('Task bulk completion', () => {
  it('only submits selected open tasks through the existing firm-scoped completion endpoint', () => {
    expect(bulkMutation).toContain('visible.filter(task => selectedTaskIds.includes(task.id) && !task.completed)');
    expect(bulkMutation).toContain('setCompleted({ data: { firmId, taskId: task.id, expectedUpdatedAt: task.updated_at, completed: true } })');
    expect(completion).toContain(".eq('id', data.taskId).eq('firm_id', data.firmId)");
  });

  it('handles partial failures without falsely reporting every task as completed', () => {
    expect(bulkMutation).toContain('Promise.allSettled');
    expect(bulkMutation).toContain("result.status === 'fulfilled'");
    expect(bulkMutation).toContain("result.status === 'rejected'");
    expect(bulkMutation).toContain('could not be completed');
  });

  it('clears selection after completion and refreshes task, dashboard and CRM data', () => {
    expect(bulkMutation).toContain('failedTaskIds: selected.filter');
    expect(bulkMutation).toContain('setSelectedTaskIds(result.failedTaskIds)');
    expect(bulkMutation).toContain("['firm', firmId, 'task-workspace']");
    expect(bulkMutation).toContain("['firm', firmId, 'dashboard']");
    expect(bulkMutation).toContain("['crm', firmId]");
  });

  it('provides select-visible and complete-selected controls and clarifies paginated search scope', () => {
    expect(workspace).toContain('Select open tasks shown');
    expect(workspace).toContain('Complete selected');
    expect(workspace).toContain('Search and filters apply to loaded tasks; summary cards show firm-wide totals.');
  });

  it('reassigns only selected open tasks while preserving their matter, due date and title', () => {
    expect(assignmentMutation).toContain('visible.filter(task => selectedTaskIds.includes(task.id) && !task.completed)');
    expect(assignmentMutation).toContain("action: 'assign'");
    expect(assignmentMutation).toContain('expectedUpdatedAt: task.updated_at');
    expect(assignmentMutation).not.toMatch(/title:|matterId:|dueAt:/);
    const server = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
    expect(server).toContain(".eq('updated_at', data.expectedUpdatedAt)");
    expect(server).toContain("if (data.action === 'assign') write = write.eq('completed', false)");
    expect(assignmentMutation).toContain('assigneeId: bulkAssigneeId');
  });

  it('limits concurrent updates and reports partial assignment failures accurately', () => {
    expect(assignmentMutation).toContain('index += 10');
    expect(assignmentMutation).toContain('Promise.allSettled');
    expect(assignmentMutation).toContain('could not be reassigned');
  });

  it('requires an explicit assignee choice and exposes a bulk assignment control', () => {
    expect(assignmentMutation).toContain("bulkAssigneeId === '__unset__'");
    expect(workspace).toContain('Assign selected');
    expect(workspace).toContain('Choose assignee…');
    expect(workspace).toContain('Unassigned');
  });

  it('retains only failed assignment selections so users can retry safely', () => {
    expect(assignmentMutation).toContain('failedTaskIds: selected.filter');
    expect(assignmentMutation).toContain('setSelectedTaskIds(result.failedTaskIds)');
    expect(assignmentMutation).toContain("if (!result.failed) setBulkAssigneeId('__unset__')");
  });
});
