import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063912_prevent_last_active_owner_removal.sql'),
  'utf8',
);

describe('Last active firm owner invariant', () => {
  it('protects the last active owner from demotion, suspension and deletion', () => {
    expect(migration).toContain("old.role <> 'owner'");
    expect(migration).toContain("old.status <> 'active'");
    expect(migration).toContain("new.role = 'owner' and new.status = 'active'");
    expect(migration).toContain('before update of role, status or delete');
    expect(migration).toContain('A firm must retain at least one active owner.');
  });

  it('serializes concurrent owner-removal attempts within each firm', () => {
    expect(migration).toContain('pg_advisory_xact_lock(hashtextextended(_firm::text, 0))');
    expect(migration).toContain("m.id <> old.id");
    expect(migration).toContain("m.role = 'owner'");
    expect(migration).toContain("m.status = 'active'");
  });

  it('allows cascading cleanup when a firm itself is deleted', () => {
    expect(migration).toContain('pg_trigger_depth() > 1');
  });
});
