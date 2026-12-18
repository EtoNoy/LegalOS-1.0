import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063620_align_storage_policies_with_document_versions.sql'),
  'utf8',
);
const storagePolicyHardening = readFileSync(\n  resolve(process.cwd(), 'supabase/migrations/20261218115056_remove_permissive_storage_all_policy.sql'),\n  'utf8',\n);\nconst cleanupMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063627_atomic_failed_document_cleanup.sql'),
  'utf8',
);

describe('Version-aware private document storage policies', () => {
  it('replaces the logical-document current-path checks with immutable version paths', () => {
    expect(migration).toContain('drop policy if exists "Firm members can read private legal documents"');
    expect(migration).toContain('where v.storage_path = storage.objects.name');
    expect(migration).not.toContain('d.storage_path = storage.objects.name');
  });

  it('allows only the uploader to create or continue their pending version', () => {
    for (const policy of ['for insert', 'for update']) {
      const start = migration.indexOf(policy);
      expect(start).toBeGreaterThan(-1);
      const end = migration.indexOf(');', start);
      const body = migration.slice(start, end);
      expect(body).toContain("v.status = 'uploading'");
      expect(body).toContain('v.uploaded_by = auth.uid()');
      expect(body).toContain('public.can_access_document(v.document_id, v.firm_id)');
    }
  });

  it('removes the broad permissive ALL policy so command-specific object rules cannot be bypassed', () => {\n    expect(storagePolicyHardening).toContain('drop policy if exists \\"Private legal storage ethical wall\\" on storage.objects');\n    expect(storagePolicyHardening).not.toContain('create policy');\n  });\n\n  it('limits reads to available versions and cleanup to the uploader’s own failed version', () => {
    expect(migration).toContain("v.status = 'available'");
    expect(migration).toContain("v.status = 'failed'");
    expect(migration).toContain('public.can_access_document(v.document_id, v.firm_id)');
    expect(migration).not.toContain('v.storage_cleaned_at');
    expect(cleanupMigration).toContain('add column if not exists storage_cleaned_at timestamptz');
    expect(cleanupMigration).toContain('public.complete_failed_document_version_cleanup');
  });
});
