import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/20261216063916_atomic_matter_checklist_creation.sql', 'utf8');
const functions = readFileSync('src/lib/legalos/firm.functions.ts', 'utf8');
const workspace = readFileSync('src/components/legalos/task-workspace.tsx', 'utf8');

describe('atomic matter checklist creation', () => {
  it('validates firm membership, ethical-wall access, active assignee and bounded input in the database', () => {
    expect(migration).toContain('public.is_firm_member(_firm_id)');
    expect(migration).toContain('public.can_access_matter(m.id)');
    expect(migration).toContain("fm.status = 'active'");
    expect(migration).toContain('requested_count > 50');
    expect(migration).toContain('security invoker');
    expect(migration).toContain('revoke all on function public.create_firm_tasks_batch');
  });

  it('inserts all selected checklist items in one database statement', () => {
    expect(migration).toContain('insert into public.tasks');
    expect(migration).toContain('jsonb_to_recordset(_tasks)');
    expect(migration).toContain('returning public.tasks.*');
    expect(functions).toContain("rpc('create_firm_tasks_batch'");
  });

  it('does not create checklist tasks one at a time from the browser', () => {
    const mutation = workspace.slice(workspace.indexOf('const applyTemplateMutation'), workspace.indexOf('const openTaskEditor'));
    expect(mutation).toContain('createTasksBatch');
    expect(mutation).not.toContain('for (const item of tasksToCreate)');
    expect(mutation).not.toContain('failures');
  });
});
