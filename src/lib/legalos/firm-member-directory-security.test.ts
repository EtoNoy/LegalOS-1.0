import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/20261216063925_privacy_aware_firm_member_directory.sql', 'utf8');
const functions = readFileSync('src/lib/legalos/firm.functions.ts', 'utf8');

describe('privacy-aware firm member directory', () => {
  it('requires active firm membership and limits email exposure to owners or the member themselves', () => {
    expect(migration).toContain('public.is_firm_member(_firm_id)');
    expect(migration).toContain("public.has_firm_role(_firm_id, array['owner']::public.firm_role[])");
    expect(migration).toContain('case when owner_access or fm.user_id = auth.uid() then p.email else null end');
    expect(migration).toContain('(owner_access or fm.status = \'active\')');
    expect(migration).toContain('security definer');
    expect(migration).toContain('set search_path = public');
    expect(migration).toContain('revoke all on function public.get_firm_member_directory(uuid) from public, anon');
  });

  it('uses the protected roster function instead of relying on cross-user profile reads', () => {
    const ownerDirectory = functions.slice(functions.indexOf('export const getMembers ='), functions.indexOf('export const addMember ='));
    const taskDirectory = functions.slice(functions.indexOf('export const getFirmTaskWorkspace'), functions.indexOf('export const createFirmTask'));
    expect(ownerDirectory).toContain('loadFirmMemberDirectory(context.supabase, data.firmId)');
    expect(taskDirectory).toContain('loadFirmMemberDirectory(context.supabase, data.firmId)');
    expect(ownerDirectory).not.toContain("from('profiles')");
    expect(taskDirectory).not.toContain("from('profiles')");
  });
});
