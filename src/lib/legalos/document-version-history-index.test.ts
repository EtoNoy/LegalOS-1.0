import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217120000_document_version_history_index.sql'),
  'utf8',
);
const functions = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('Document version history query index', () => {
  it('indexes firm-scoped document version history in display order', () => {
    expect(migration).toContain('on public.document_versions (firm_id, document_id, version_number desc)');
    const handler = functions.slice(
      functions.indexOf('export const getFirmDocumentVersions'),
      functions.indexOf('export const createFirmDocumentVersion'),
    );
    expect(handler).toContain(".eq('firm_id', data.firmId).eq('document_id', data.documentId)");
    expect(handler).toContain(".order('version_number', { ascending: false })");
  });
});
