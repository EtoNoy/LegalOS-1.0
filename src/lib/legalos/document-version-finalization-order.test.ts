import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063640_prevent_stale_document_version_finalization.sql'),
  'utf8',
);

describe('Document version finalisation ordering', () => {
  it('serializes finalisation on the logical document before checking the current version', () => {
    const documentLock = migration.indexOf('from public.documents');
    const matterLock = migration.indexOf('for share');
    const versionLock = migration.indexOf('from public.document_versions', documentLock);
    const staleCheck = migration.indexOf('current_version.version_number > v.version_number');
    const update = migration.indexOf("update public.documents set");
    expect(documentLock).toBeGreaterThanOrEqual(0);
    expect(migration.slice(documentLock, matterLock)).toContain('for update');
    expect(matterLock).toBeGreaterThan(documentLock);
    expect(versionLock).toBeGreaterThan(matterLock);
    expect(staleCheck).toBeGreaterThan(versionLock);
    expect(update).toBeGreaterThan(staleCheck);
  });

  it('retains firm membership, ethical-wall and storage-object validation', () => {
    expect(migration).toContain('public.is_firm_member(_firm_id)');
    expect(migration).toContain('public.can_access_document(v.document_id, _firm_id)');
    expect(migration).toContain("bucket_id = 'legal-documents'");
    expect(migration).toContain('A newer document version has already been finalised.');
  });

  it('keeps the privileged RPC unavailable to public and anonymous callers', () => {
    expect(migration).toContain('revoke execute on function public.finalize_document_version(uuid, uuid) from public, anon');
    expect(migration).toContain('grant execute on function public.finalize_document_version(uuid, uuid) to authenticated');
  });
});
