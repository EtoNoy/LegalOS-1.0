import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261218122500_serialize_rls_matter_writes_with_ethical_wall_changes.sql'),
  'utf8',
);

const functionStart = migration.indexOf('create or replace function public.lock_matter_access_for_write()');
const firstTrigger = migration.indexOf('create trigger zz_lock_matter_access_before_write');
const functionBody = migration.slice(functionStart, firstTrigger);

describe('Direct RLS matter-write serialization', () => {
  it('uses a SECURITY DEFINER trigger with an empty search path and active firm membership', () => {
    expect(functionBody).toContain('security definer');
    expect(functionBody).toContain("set search_path = ''");
    expect(functionBody).toContain('auth.uid() is null');
    expect(functionBody).toContain('public.is_firm_member(row_firm_id)');
    expect(functionBody).toContain("revoke all on function public.lock_matter_access_for_write() from public, anon, authenticated;");
  });

  it('locks every old and new matter in deterministic UUID order before checking access', () => {
    expect(functionBody).toContain('unnest(array[old_matter_id, new_matter_id])');
    expect(functionBody).toContain('order by requested.matter_id');
    const lock = functionBody.indexOf('for share');
    const access = functionBody.indexOf('public.can_access_matter(target_matter_id)');
    expect(lock).toBeGreaterThan(-1);
    expect(access).toBeGreaterThan(lock);
    expect(functionBody).toContain('m.firm_id = row_firm_id');
  });

  it('checks both sides of matter moves and prevents changing the firm boundary', () => {
    expect(functionBody).toContain('old_matter_id := old.matter_id');
    expect(functionBody).toContain('new_matter_id := new.matter_id');
    expect(functionBody).toContain('old.firm_id is distinct from new.firm_id');
    expect(functionBody).toContain('A record cannot be moved between firms.');
  });

  it('allows parent-matter FK cascades while protecting ordinary user deletes', () => {
    expect(functionBody).toContain("tg_op = 'DELETE' and pg_trigger_depth() > 1");
    expect(functionBody).toContain('return old;');
    expect(functionBody).toContain('for share');
  });

  it.each([
    'communications',
    'document_folders',
    'documents',
    'invoices',
    'matter_disclosure_items',
    'matter_events',
    'matter_evidence_items',
    'matter_parties',
    'matter_time_entries',
    'tasks',
  ])('attaches the matter lock to direct writes on %s', table => {
    const trigger = migration.match(
      new RegExp(`create trigger zz_lock_matter_access_before_write\\s+before insert or update or delete on public\\.${table}\\b`, 'i'),
    );
    expect(trigger).not.toBeNull();
  });

  it('protects append-only evidence custody event inserts', () => {
    expect(migration).toMatch(
      /create trigger zz_lock_matter_access_before_write\s+before insert on public\.matter_evidence_custody_events\b/i,
    );
  });

  it('does not grant direct execution of the trigger function to API roles', () => {
    expect(migration).not.toMatch(/grant execute on function public\.lock_matter_access_for_write\(\)/i);
    expect(migration).not.toContain('to anon;');
    expect(migration).not.toContain('to authenticated;');
  });
});
