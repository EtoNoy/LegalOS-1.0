import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063627_atomic_failed_document_cleanup.sql'),
  'utf8',
);
const functions = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('Atomic failed document cleanup', () => {
  it('ensures the cleanup timestamp exists before the RPC uses it', () => {
    expect(migration).toContain('add column if not exists storage_cleaned_at timestamptz');
    expect(migration.indexOf('add column if not exists storage_cleaned_at')).toBeLessThan(
      migration.indexOf('create or replace function public.complete_failed_document_version_cleanup'),
    );
  });

  it('records the cleanup state and audit event in the same database function', () => {
    expect(migration).toContain("set storage_cleaned_at = now()");
    expect(migration).toContain("action = 'failed_file_removed'");
    expect(migration).toContain("auth.uid()");
    expect(migration).toContain('public.can_access_document(v.document_id, _firm_id)');
    expect(migration).toContain('revoke execute on function public.mark_failed_document_version_cleaned(uuid, uuid) from public, anon, authenticated');
    expect(migration).toContain('revoke execute on function public.record_failed_document_file_removal(uuid, uuid) from public, anon, authenticated');
  });

  it('uses one atomic completion RPC after storage removal', () => {
    const start = functions.indexOf('export const cleanupFailedFirmDocumentVersion');
    const end = functions.indexOf('\n\nexport const ', start + 20);
    const handler = functions.slice(start, end);
    expect(handler).toContain("storage.from('legal-documents').remove([version.data.storage_path])");
    expect(handler).toContain(".select('storage_path,status,uploaded_by,storage_cleaned_at')");
    expect(handler).toContain('if (!version.data.storage_cleaned_at)');
    expect(handler).toContain("cleanupRpc('complete_failed_document_version_cleanup'");
    expect(handler).not.toContain("rpc('mark_failed_document_version_cleaned'");
    expect(handler).not.toContain("rpc('record_failed_document_file_removal'");
  });
});
