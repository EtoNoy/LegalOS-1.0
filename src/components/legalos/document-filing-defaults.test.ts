import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217140000_member_accessible_document_filing_defaults.sql'),
  'utf8',
);
const matterFolderMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217170000_auto_seed_matter_document_folders.sql'),
  'utf8',
);
const functions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');

describe('Firm document filing defaults', () => {
  it('exposes only safe filing conventions to active firm members', () => {
    expect(migration).toContain("array['owner','solicitor','staff']::public.firm_role[]");
    expect(migration).toContain("'folderTemplate'");
    expect(migration).toContain("'fileNamingConvention'");
    expect(migration).toContain("'defaultDocumentCategory'");
    expect(migration).not.toContain("'security'");
    expect(migration).not.toContain("'billing'");
    expect(migration).toContain('revoke all on function public.get_firm_document_defaults(uuid) from public, anon');
    expect(migration).toContain('grant execute on function public.get_firm_document_defaults(uuid) to authenticated');
  });

  it('loads filing defaults without exposing the full owner-only settings register', () => {
    expect(functions).toContain("rpc('get_firm_document_defaults'");
    expect(workspace).toContain('useServerFn(getFirmDocumentDefaults)');
    expect(workspace).toContain("queryKey: ['firm', firmId, 'document-filing-defaults']");
  });

  it('preselects the configured document category and shows the naming convention as guidance', () => {
    expect(workspace).toContain('configuredDefaultCategory || \'Other\'');
    expect(workspace).toContain('Preselected from your firm’s Documents & data settings.');
    expect(workspace).toContain('Firm file-naming standard:');
    expect(workspace).toContain('configuredFolderTemplate');
    expect(workspace).toContain('Firm’s preferred matter structure:');
    expect(workspace).toContain('LegalOS preserves the original file name.');
  });
  it('creates missing matter folders from the configured template without duplicating or moving existing folders', () => {
    expect(workspace).toContain('createMatterFolderStructureMutation');
    expect(workspace).toContain("folder.scope === 'matter' && folder.matter_id === matter.id && !folder.parent_id");
    expect(workspace).toContain('existingNames.has(name.toLocaleLowerCase())');
    expect(workspace).toContain("scope: 'matter', clientId: matter.client_id ?? '', matterId: matter.id, parentId: ''");
    expect(workspace).toContain('Apply matter template');
    expect(workspace).toContain('documentFoldersQuery.isPending || documentFoldersQuery.isError');
    expect(workspace).toContain('Retry to create any remaining folders; existing folders will be preserved.');
    expect(workspace).toContain("queryKey: ['firm', firmId, 'document-folders']");
    expect(workspace).toContain('Select a matter and use Apply matter template to create any missing root folders');
  });

  it('automatically creates configured matter folders for new matters and supports safe backfill for existing matters', () => {
    expect(matterFolderMigration).toContain('security definer');
    expect(matterFolderMigration).toContain("set search_path = ''");
    expect(matterFolderMigration).toContain("fs.documents ->> 'folderTemplate'");
    expect(matterFolderMigration).toContain('after insert on public.matters');
    expect(matterFolderMigration).toContain("values (new.firm_id, folder_name, 'matter', new.client_id, new.id)");
    expect(matterFolderMigration).toContain('on conflict do nothing');
    expect(matterFolderMigration).toContain('create trigger document_folders_audit');
    expect(matterFolderMigration).toContain('execute function public.write_audit_event()');
    expect(matterFolderMigration).toContain('revoke all on function public.seed_matter_document_folders()');
    expect(workspace).toContain('createMatterFolderStructureMutation');
    expect(workspace).toContain('Apply matter template');
    expect(workspace).toContain('existing folders will be preserved');
  });

});
