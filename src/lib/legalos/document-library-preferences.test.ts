import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('per-member document library preferences', () => {
  const migration = read('supabase/migrations/20261216125219_firm_member_preferences.sql');
  const functions = read('src/lib/legalos/firm.functions.ts');
  const workspace = read('src/components/legalos/documents-workspace.tsx');
  const types = read('src/integrations/supabase/types.ts');

  it('stores preferences per firm member and supports future preference sections', () => {
    expect(migration).toContain('primary key (firm_id, user_id, section)');
    expect(migration).toContain("'document_library','workspace','notifications','calendar','appearance','communications'");
    expect(migration).toContain('octet_length(value::text) <= 16384');
  });

  it('protects personal preferences with row-level ownership policies', () => {
    expect(migration).toContain('alter table public.firm_member_preferences enable row level security');
    expect(migration.match(/user_id = \(select auth\.uid\(\)\)/g)).toHaveLength(5);
    expect(migration).toContain('grant select, insert, update, delete on public.firm_member_preferences to authenticated');
  });

  it('validates document layout preferences at the server boundary', () => {
    expect(functions).toContain('documentLibraryPreferencesSchema');
    expect(functions).toContain('export const getFirmDocumentLibraryPreferences');
    expect(functions).toContain('export const saveFirmDocumentLibraryPreferences');
    expect(functions).toContain("z.enum(['list','grid'])");
    expect(functions).toContain("z.enum(['comfortable','compact'])");
    expect(functions).toContain("z.array(z.uuid()).max(5000)");
  });

  it('loads and saves layout, density, columns and folder expansion through Supabase', () => {
    expect(workspace).toContain("['firm', firmId, 'document-library-preferences']");
    expect(workspace).toContain('saveDocumentLibraryPreferencesMutation');
    expect(workspace).toContain('expandedFolderIds: expandedPersistentFolderIds');
    expect(workspace).toContain('documentPreferencesLoadedFirmId');
    expect(workspace).toContain('450');
  });

  it('includes the new preference table in generated database types', () => {
    expect(types).toContain('firm_member_preferences: {');
  });
});
