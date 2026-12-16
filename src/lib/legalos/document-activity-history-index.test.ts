import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217170000_document_activity_history_index.sql'),
  'utf8',
);
const functions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');

describe('Document activity history index', () => {
  it('matches the firm/document scope and deterministic activity ordering', () => {
    expect(migration).toContain('document_activity_history_stable_idx');
    expect(migration).toContain('(firm_id, document_id, created_at desc, id desc)');
    expect(migration).toContain('drop index if exists public.document_activity_history_idx');
    const handler = functions.slice(
      functions.indexOf('export const getFirmDocumentActivity'),
      functions.indexOf('export const createFirmDocumentVersionPreviewUrl'),
    );
    expect(handler).toContain(".eq('firm_id', data.firmId).eq('document_id', data.documentId)");
    expect(handler).toContain(".order('created_at', { ascending: false }).order('id', { ascending: false })");
    expect(handler).toContain('created_at.lt.');
    expect(handler).toContain('id.lt.');
    expect(handler).toContain('nextCursor');
    expect(handler).not.toContain('.range(');
  });
});
