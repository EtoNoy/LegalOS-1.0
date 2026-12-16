import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('account-synced document saved views', () => {
  const migration = read('supabase/migrations/20261216124639_document_saved_views_user_scope.sql');
  const functions = read('src/lib/legalos/firm.functions.ts');
  const workspace = read('src/components/legalos/documents-workspace.tsx');
  const types = read('src/integrations/supabase/types.ts');

  it('stores views per firm and authenticated user with bounded filter data', () => {
    expect(migration).toContain('user_id uuid not null references auth.users(id)');
    expect(migration).toContain('jsonb_typeof(filters) = \'object\'');
    expect(migration).toContain('octet_length(filters::text) <= 16384');
    expect(migration).toContain('on public.document_saved_views (firm_id, user_id, lower(name))');
  });

  it('enforces row ownership for every database operation', () => {
    expect(migration).toContain('alter table public.document_saved_views enable row level security');
    expect(migration.match(/user_id = \(select auth\.uid\(\)\)/g)).toHaveLength(5);
    expect(migration).toContain('grant select, insert, update, delete on public.document_saved_views to authenticated');
  });

  it('validates filters and scopes all server operations to the active user and firm', () => {
    expect(functions).toContain('documentSavedViewFiltersSchema');
    expect(functions).toContain('export const getFirmDocumentSavedViews');
    expect(functions).toContain('export const saveFirmDocumentSavedView');
    expect(functions).toContain('export const deleteFirmDocumentSavedView');
    expect(functions).toContain('export const importFirmDocumentSavedViews');
    expect(functions).toContain(".max(50)");
    expect(functions).toContain('user_id: context.userId');
    expect(functions).toContain(".eq('user_id', context.userId)");
    expect(functions).toContain("z.enum(['all','unlinked','client','matter'])");
  });

  it('loads and mutates saved views through the server instead of browser-only storage', () => {
    expect(workspace).toContain("['firm', firmId, 'document-saved-views']");
    expect(workspace).toContain('saveDocumentSavedViewMutation');
    expect(workspace).toContain('deleteDocumentSavedViewMutation');
    expect(workspace).toContain('crypto.randomUUID()');
    expect(workspace).toContain('importDocumentSavedViews');
    expect(workspace).toContain('getSavedDocumentViewStorageKey(firmId)');
    expect(workspace).not.toContain('legalos:document-saved-views:v1:');
    expect(workspace).not.toContain('setSavedDocumentViews');
  });

  it('includes the saved-view table in generated database types', () => {
    expect(types).toContain('document_saved_views: {');
  });
});
