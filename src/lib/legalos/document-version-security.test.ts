import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216120000_document_version_ethical_wall_rpc_hardening.sql'), 'utf8');

describe('Document version privileged RPC ethical-wall enforcement', () => {
  it.each(['create_document_version', 'finalize_document_version', 'fail_document_version', 'mark_failed_document_version_cleaned'])('%s checks and serializes access to the parent matter', name => {
    const start = migration.indexOf('function public.' + name);
    expect(start).toBeGreaterThanOrEqual(0);
    const next = migration.indexOf('create or replace function public.', start + 30);
    const body = migration.slice(start, next < 0 ? migration.length : next);
    expect(body).toContain('public.can_access_document(');
    expect(body).toContain('public.matters');
    expect(body).toContain('for share');
  });
  it('does not grant privileged RPC execution to anonymous or public roles', () => {
    expect(migration.match(/revoke execute on function public\\./g)).toHaveLength(4);
    expect(migration.match(/grant execute on function public\\./g)).toHaveLength(4);
  });
});
