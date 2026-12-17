import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216063856_matter_time_entries.sql'), 'utf8');
const correctionMigration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216063900_matter_time_entry_corrections.sql'), 'utf8');
const source = readFileSync(resolve(process.cwd(), 'src/lib/legalos/crm.functions.ts'), 'utf8');
const ui = readFileSync(resolve(process.cwd(), 'src/components/legalos/client-matter-workspace.tsx'), 'utf8');
const evidenceSource = readFileSync(resolve(process.cwd(), 'src/lib/legalos/evidence.functions.ts'), 'utf8');

describe('Matter time recording', () => {
  it('stores bounded, matter-scoped work logs with an efficient history index', () => {
    expect(migration).toContain('duration_minutes between 1 and 1440');
    expect(migration).toContain('char_length(btrim(description)) between 1 and 1000');
    expect(migration).toContain('foreign key (matter_id, firm_id)');
    expect(migration).toContain('matter_time_entries_history_idx');
    expect(migration).toContain('billable boolean not null default true');
    expect(migration).toContain('description_changed');
    expect(correctionMigration).toContain('update_matter_time_entry');
    expect(correctionMigration).toContain('delete_matter_time_entry');
    expect(migration).toContain('public.capture_matter_time_entry_activity');
    expect(migration).not.toContain('execute function public.write_audit_event()');
  });

  it('applies firm membership, own-entry and ethical-wall access policies', () => {
    expect(migration).toContain('public.is_firm_member(firm_id)');
    expect(migration).toContain('public.can_access_matter(matter_id)');
    expect(migration).toContain('user_id = auth.uid()');
    expect(migration).toContain("array['owner','solicitor']::public.firm_role[]");
  });

  it('validates and records time through a database transaction boundary', () => {
    expect(migration).toContain('public.record_matter_time_entry');
    expect(migration).toContain('auth.uid(), btrim(_description)');
    expect(migration).toContain("_work_date > (now() at time zone 'Australia/Sydney')::date");
    expect(source).toContain("rpc('record_matter_time_entry'");
  });

  it('supports permission-checked corrections and audited removal through the authenticated server functions', () => {
    expect(source).toContain('export const updateMatterTimeEntry');
    expect(source).toContain("rpc('update_matter_time_entry'");
    expect(source).toContain("rpc('delete_matter_time_entry'");
    expect(correctionMigration).toContain('where id = _entry_id and firm_id = _firm_id and matter_id = _matter_id');
    expect(ui).toContain('updateTimeEntry({ data: { ...input, entryId: editingTimeEntryId } })');
    expect(ui).toContain("window.confirm('Remove this time entry?");
    expect(ui).toContain('Correct matter time');
  });

  it('binds every dynamically typed Supabase RPC call to its client', () => {
    expect(source).not.toMatch(/context\.supabase\.rpc as unknown as/);
    expect(evidenceSource).not.toMatch(/context\.supabase\.rpc as unknown as/);
    expect(source.split('context.supabase.rpc.bind(context.supabase)').length - 1).toBeGreaterThanOrEqual(5);
    expect(evidenceSource).toContain('context.supabase.rpc.bind(context.supabase)');
  });

  it('shows a dedicated time tab and keeps time separate from invoice totals', () => {
    expect(ui).toContain("id: 'time', label: 'Time'");
    expect(ui).toContain('duration_minutes');
    expect(ui).toContain('Billable');
  });

  it('provides a persistent, matter-bound timer that must be reviewed before creating a time entry', () => {
    expect(ui).toContain('legalos:matter-timer:');
    expect(ui).toContain('window.sessionStorage.setItem');
    expect(ui).not.toContain('window.localStorage.setItem');
    expect(ui).toContain('work description is not persisted until you save the entry');
    expect(ui).toContain('Stop & review');
    expect(ui).toContain('Review & save');
    expect(ui).toContain('rounded up to the next minute');
    expect(ui).toContain('activeMatterTimer.matterId === activeMatterId');
    expect(ui).toContain('Discard this unsaved timer?');
    expect(ui).toContain("if (activeMatterTimer?.matterId === activeMatterId) { setActiveMatterTimer(null); setTimerDescription(''); }");
  });
});
