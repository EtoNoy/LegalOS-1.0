import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/20261216063920_task_completion_timestamps.sql', 'utf8');
const workspace = readFileSync('src/components/legalos/task-workspace.tsx', 'utf8');
const functions = readFileSync('src/lib/legalos/firm.functions.ts', 'utf8');
const crmFunctions = readFileSync('src/lib/legalos/crm.functions.ts', 'utf8');
const matterWorkspace = readFileSync('src/components/legalos/client-matter-workspace.tsx', 'utf8');

describe('task completion timestamps', () => {
  it('records a completion transition and clears the timestamp when reopened', () => {
    expect(migration).toContain('before insert or update of completed on public.tasks');
    expect(migration).toContain('new.completed_at := now()');
    expect(migration).toContain('new.completed_at := null');
    expect(migration).toContain('old.completed is distinct from true');
  });

  it('does not invent completion dates for historical tasks', () => {
    expect(migration).toContain('Historical completed tasks');
    expect(migration).not.toContain('update public.tasks set completed_at');
  });

  it('shows and exports the recorded completion timestamp', () => {
    expect(functions).toContain('completed_at,created_at');
    expect(workspace).toContain('Completed at');
    expect(workspace).toContain("'Completed ' + dueLabel(task.completed_at, zone)");
    expect(crmFunctions).toContain('completed_at,created_at');
    expect(matterWorkspace).toContain('Completed · date not recorded');
  });
});
