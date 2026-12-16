import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063536_harden_atomic_document_upload_metadata.sql'),
  'utf8',
);

describe('Atomic document upload metadata hardening', () => {
  it('rejects NULL, blank and overlong filename or MIME metadata before creating records', () => {
    expect(migration).toContain("_filename is null or char_length(btrim(_filename)) not between 1 and 255");
    expect(migration).toContain("_mime_type is null or btrim(_mime_type) = ''");
    expect(migration).toContain("if _status is null or _status not in");
  });

  it('retains the database-side extension and MIME allowlist', () => {
    expect(migration).toContain("extension = 'pdf' and _mime_type = 'application/pdf'");
    expect(migration).toContain("extension = 'docx' and _mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'");
    expect(migration).toContain('The file extension and permitted document type do not match.');
  });

  it('preserves tenant and matter ethical-wall checks and authenticated-only execution', () => {
    expect(migration).toContain('public.is_firm_member(_firm_id)');
    expect(migration).toContain('public.can_access_matter(_matter_id)');
    expect(migration).toContain('from public, anon');
    expect(migration).toContain('to authenticated');
    expect(migration).toContain('set search_path = public');
  });
});
