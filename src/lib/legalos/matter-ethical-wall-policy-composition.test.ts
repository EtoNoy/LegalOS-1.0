import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261218114500_enforce_matter_ethical_wall_policies.sql'),
  'utf8',
);

function policyBlock(name: string): string {
  const start = migration.indexOf(`create policy "${name}"`);
  expect(start, `missing policy: ${name}`).toBeGreaterThanOrEqual(0);
  const next = migration.indexOf('create policy "', start + 20);
  return migration.slice(start, next < 0 ? migration.length : next);
}

describe('Matter ethical-wall policy composition', () => {
  it.each([
    'communications',
    'document_activity',
    'document_folders',
    'documents',
    'invoices',
    'matter_disclosure_items',
    'matter_events',
    'matter_evidence_custody_events',
    'matter_evidence_items',
    'matter_parties',
    'matters',
    'payments',
    'tasks',
  ])('removes the previous permissive policy set for %s before installing scoped policies', table => {
    expect(migration).toMatch(new RegExp(`drop policy if exists "[^"]+" on public\\.${table};`));
  });

  it('uses the central document access predicate for document metadata and history', () => {
    expect(policyBlock('Members can read accessible documents')).toContain('public.can_access_document(id, firm_id)');
    expect(policyBlock('Members can read accessible document activity')).toContain('public.can_access_document(document_id, firm_id)');
    expect(policyBlock('Members can read accessible document versions')).toContain('public.can_access_document(document_id, firm_id)');
  });

  it('scopes matter-bound records for read, insert and update operations', () => {
    for (const name of [
      'Members read accessible matter events',
      'Members create accessible matter events',
      'Members update accessible matter events',
      'Members read accessible evidence items',
      'Members create accessible evidence items',
      'Members update accessible evidence items',
      'Members read accessible matter parties',
      'Members create accessible matter parties',
      'Members update accessible matter parties',
      'Members read accessible disclosure items',
      'Members create accessible disclosure items',
      'Members update accessible disclosure items',
    ]) {
      expect(policyBlock(name)).toContain('public.can_access_matter(matter_id)');
    }
  });

  it('preserves matter-level restrictions on optional matter links', () => {
    for (const name of [
      'Members read accessible communications',
      'Members create accessible communications',
      'Members update accessible communications',
      'Members can read accessible document folders',
      'Members can create accessible document folders',
      'Members can update accessible document folders',
      'Members read accessible tasks',
      'Members create accessible tasks',
      'Members update accessible tasks',
    ]) {
      expect(policyBlock(name)).toContain('(matter_id is null or public.can_access_matter(matter_id))');
    }
  });

  it('combines billing role permissions and ethical-wall checks in the same policies', () => {
    for (const name of [
      'Lawyers read accessible invoices',
      'Lawyers create accessible invoices',
      'Lawyers update accessible invoices',
    ]) {
      const block = policyBlock(name);
      expect(block).toContain("array['owner','solicitor']::public.firm_role[]");
      expect(block).toContain('public.can_access_matter(matter_id)');
    }
    expect(policyBlock('Lawyers read accessible payments')).toContain('public.can_access_matter(i.matter_id)');
  });

  it('prevents non-owners from creating restricted matters and retains access checks on updates', () => {
    expect(policyBlock('Lawyers create ordinary matters')).toContain('not is_restricted');
    expect(policyBlock('Lawyers create ordinary matters')).toContain("array['owner']::public.firm_role[]");
    expect(policyBlock('Lawyers update accessible matters')).toContain('public.can_access_matter(id)');
  });

  it('does not leave broad ALL policies or broad firm-member matter reads in the migration', () => {
    expect(migration).not.toMatch(/create policy "[^"]+"[\\s\\S]{0,200}for all/i);
    expect(migration).not.toMatch(/using\\s*\\(public\\.is_firm_member\\(firm_id\\)\\)\\s*;/i);
  });
});
