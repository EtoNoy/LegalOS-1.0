import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063340_matter_ethical_walls.sql'),
  'utf8',
);

function bodyBetween(startText: string, endText: string) {
  const start = migration.indexOf(startText);
  const end = migration.indexOf(endText, start + startText.length);
  expect(start, `missing ${startText}`).toBeGreaterThanOrEqual(0);
  expect(end, `missing ${endText}`).toBeGreaterThan(start);
  return migration.slice(start, end);
}

describe('Matter ethical-wall administration invariants', () => {
  it('allows only an active firm owner to change matter restrictions', () => {
    const body = bodyBetween(
      'create or replace function public.set_matter_access(',
      'revoke execute on function public.set_matter_access',
    );
    expect(body).toContain("public.has_firm_role(_firm_id, array['owner']::public.firm_role[])");
    expect(body).toContain('auth.uid()');
    expect(body).toContain('where id = _matter_id and firm_id = _firm_id');
  });

  it('locks the matter row before replacing grants to serialize concurrent changes', () => {
    const body = bodyBetween(
      'create or replace function public.set_matter_access(',
      'revoke execute on function public.set_matter_access',
    );
    expect(body).toMatch(/where id = _matter_id and firm_id = _firm_id\s+for update/i);
    expect(body.indexOf('for update')).toBeLessThan(body.indexOf('delete from public.matter_access_grants'));
    expect(body).toContain('delete from public.matter_access_grants');
    expect(body).toContain('insert into public.matter_access_grants');
  });

  it('rejects grants to suspended, foreign-firm or unknown users', () => {
    const body = bodyBetween(
      'create or replace function public.set_matter_access(',
      'revoke execute on function public.set_matter_access',
    );
    expect(body).toContain('from public.firm_memberships');
    expect(body).toContain('firm_id = _firm_id');
    expect(body).toContain("status = 'active'");
    expect(body).toContain('user_id = any(_user_ids)');
    expect(body).toContain('Every authorised person must be an active member of this firm.');
  });

  it('records who changed restrictions and the resulting authorised-user list', () => {
    const body = bodyBetween(
      'create or replace function public.set_matter_access(',
      'revoke execute on function public.set_matter_access',
    );
    expect(body).toContain('insert into public.matter_access_activity');
    expect(body).toContain('auth.uid()');
    expect(body).toContain("'matter_restricted'");
    expect(body).toContain("'matter_unrestricted'");
    expect(body).toContain("'access_grants_changed'");
    expect(body).toContain("'authorised_user_ids'");
  });

  it('makes matter access checks depend on active membership and explicit grants for restricted matters', () => {
    const access = bodyBetween(
      'create or replace function public.can_access_matter(',
      'create or replace function public.can_access_document(',
    );
    expect(access).toContain('public.is_firm_member(m.firm_id)');
    expect(access).toContain('not m.is_restricted');
    expect(access).toContain("array['owner']::public.firm_role[]");
    expect(access).toContain('g.user_id = auth.uid()');
    expect(access).toContain('g.firm_id = m.firm_id');
  });

  it('does not expose matter-access administration to anonymous or PUBLIC callers', () => {
    expect(migration).toContain(
      'revoke execute on function public.set_matter_access(uuid, uuid, boolean, uuid[]) from public, anon;',
    );
    expect(migration).toContain(
      'grant execute on function public.set_matter_access(uuid, uuid, boolean, uuid[]) to authenticated;',
    );
  });
});
