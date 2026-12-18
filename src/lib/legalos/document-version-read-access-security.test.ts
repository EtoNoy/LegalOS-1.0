import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261218114456_secure_document_version_read_access.sql'),
  'utf8',
);
const initialMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063323_immutable_document_versions.sql'),
  'utf8',
);
const application = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('Document version read access and ethical-wall isolation', () => {
  it('replaces the broad firm-member SELECT policy with a matter-aware access predicate', () => {
    expect(migration).toContain('drop policy if exists "Firm members can read document versions"');
    expect(migration).toContain('create policy "Members can read accessible document versions"');
    expect(migration).toContain('using (public.can_access_document(document_id, firm_id))');
    expect(migration).not.toMatch(/using\s*\(public\.is_firm_member\(firm_id\)\)\s*;/);
  });

  it('removes the permissive ALL policy that could OR around command-specific policies', () => {
    expect(migration).toContain('drop policy if exists "Document version ethical wall"');
    expect(migration).not.toContain('for all');
  });

  it('grants only version reads to authenticated clients and keeps writes RPC-only', () => {
    expect(migration).toContain('grant select on table public.document_versions to authenticated');
    expect(migration).toMatch(/revoke insert, update, delete on table public\.document_versions from anon, authenticated/i);
    expect(migration).not.toMatch(/grant\s+(?:insert|update|delete|all)[\s\S]{0,120}document_versions[\s\S]{0,80}authenticated/i);
  });

  it('requires active membership, uploader ownership, pending state and matter access for policy writes', () => {
    expect(migration).toContain('public.is_firm_member(firm_id)');
    expect(migration).toContain('uploaded_by = (select auth.uid())');
    expect(migration).toContain("status = 'uploading'");
    expect(migration).toContain("status in ('available', 'failed')");
    expect(migration).toContain('public.can_access_document(document_id, firm_id)');
  });

  it('preserves the original RPC-only workflow and exposes version rows to the server functions that need them', () => {
    expect(initialMigration).toContain('create or replace function public.create_document_version');
    expect(initialMigration).toContain('create or replace function public.finalize_document_version');
    expect(application).toContain("context.supabase.from('document_versions')");
    expect(application).toContain("rpc('finalize_document_version'");
    expect(application).toContain("rpc('create_document_version'");
  });
});


describe('Document signed-link availability gate', () => {
  it('only issues previews and downloads for versions marked available', () => {
    const previewStart = application.indexOf('export const createFirmDocumentVersionPreviewUrl');
    const downloadStart = application.indexOf('export const createFirmDocumentVersionDownloadUrl');
    expect(previewStart).toBeGreaterThanOrEqual(0);
    expect(downloadStart).toBeGreaterThan(previewStart);
    const preview = application.slice(previewStart, downloadStart);
    const download = application.slice(downloadStart, application.indexOf('export const cleanupFailedFirmDocumentVersion'));
    expect(preview).toContain("version.data.status !== 'available'");
    expect(download).toContain("version.data.status !== 'available'");
    expect(preview).toContain(".createSignedUrl(version.data.storage_path, 60)");
    expect(download).toContain(".createSignedUrl(version.data.storage_path, 60");
  });

  it('keeps version metadata access behind firm membership and database RLS', () => {
    const versionReads = application.match(/context\.supabase\.from\('document_versions'\)/g) ?? [];
    expect(versionReads.length).toBeGreaterThanOrEqual(3);
    expect(application).toContain("context.supabase.rpc('is_firm_member', { _firm: data.firmId })");
    expect(migration).toContain('public.can_access_document(document_id, firm_id)');
  });
});
