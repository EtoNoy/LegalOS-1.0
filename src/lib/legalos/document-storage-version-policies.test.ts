import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063620_align_storage_policies_with_document_versions.sql'),
  'utf8',
);
const storagePolicyHardening = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261218115056_remove_permissive_storage_all_policy.sql'),
  'utf8',
);
const intakeFenceMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261228170000_lock_managed_intake_objects_during_scan.sql'),
  'utf8',
);
const signedUploadMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261228180000_block_signed_uploads_for_managed_documents.sql'),
  'utf8',
);
const updateOperationMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261228190000_limit_managed_upload_operations.sql'),
  'utf8',
);
const cleanupMigration = readFileSync(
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

  it('removes the broad permissive ALL policy so command-specific object rules cannot be bypassed', () => {
    expect(storagePolicyHardening).toContain('drop policy if exists "Private legal storage ethical wall" on storage.objects');
    expect(storagePolicyHardening).not.toContain('create policy');
  });

  it('limits reads to available versions and cleanup to the uploader’s own failed version', () => {
    expect(migration).toContain("v.status = 'available'");
    expect(migration).toContain("v.status = 'failed'");
    expect(migration).toContain('public.can_access_document(v.document_id, v.firm_id)');
    expect(migration).not.toContain('v.storage_cleaned_at');
    expect(cleanupMigration).toContain('add column if not exists storage_cleaned_at timestamptz');
    expect(cleanupMigration).toContain('public.complete_failed_document_version_cleanup');
  });
  it('denies bearer signed-upload URLs while retaining standard and authenticated TUS uploads', () => {
    expect(signedUploadMigration).toContain("storage.allow_any_operation(array[");
    expect(signedUploadMigration).toContain("'storage.object.upload'");
    expect(signedUploadMigration).toContain("'storage.tus.upload.create'");
    expect(signedUploadMigration).toContain("'storage.tus.upload.part'");
    expect(signedUploadMigration).not.toContain("'storage.object.sign_upload_url'");
    expect(signedUploadMigration).toContain("raise exception 'Supabase Storage operation-aware RLS helpers are required'");
  });

  it('limits pending-version replacement to explicit upload operations', () => {
    expect(updateOperationMigration).toContain("storage.allow_any_operation(array[");
    expect(updateOperationMigration).toContain("'storage.object.upload'");
    expect(updateOperationMigration).toContain("'storage.object.upload_update'");
    expect(updateOperationMigration).not.toContain("'storage.object.move'");
    expect(updateOperationMigration).not.toContain("'storage.object.copy'");
  });

  it('serializes Storage writes against managed scanner claims and blocks post-claim replacement', () => {
    expect(intakeFenceMigration).toContain('for share');
    expect(intakeFenceMigration).toContain("set state = 'scanning'");
    expect(intakeFenceMigration).toContain("i.state in ('pending','error','scanning')");
    expect(intakeFenceMigration).toContain("i.state = 'scanning'");
    expect(intakeFenceMigration).toContain("i.state <> 'clean'");
    expect(intakeFenceMigration).toContain('public.can_write_document_storage_object(storage.objects.name)');
    expect(intakeFenceMigration).toContain('if not found then\n    -- Ordinary Document Centre uploads');
  });
});
