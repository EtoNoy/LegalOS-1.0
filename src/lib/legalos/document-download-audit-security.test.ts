import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216230000_harden_document_download_audit_rpc.sql'),
  'utf8',
);

describe('Document download audit RPC security', () => {
  it('checks matter ethical-wall access inside the SECURITY DEFINER function', () => {
    expect(migration).toContain('security definer');
    expect(migration).toContain('auth.uid() is null or not public.is_firm_member(_firm_id)');
    expect(migration).toContain('public.can_access_document(_document_id, _firm_id)');
    expect(migration).toContain('and document_id = _document_id');
    expect(migration).toContain("and status = 'available'");
  });

  it('only grants the hardened RPC to authenticated members', () => {
    expect(migration).toContain('revoke execute on function public.record_document_download_link(uuid, uuid, uuid) from public, anon');
    expect(migration).toContain('grant execute on function public.record_document_download_link(uuid, uuid, uuid) to authenticated');
  });
});
