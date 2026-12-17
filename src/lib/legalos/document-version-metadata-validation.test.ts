import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217230000_validate_document_version_metadata.sql'),
  'utf8',
);

describe('document version metadata database validation', () => {
  it('retains firm membership, document and ethical-wall access checks', () => {
    expect(migration).toContain('public.is_firm_member(_firm_id)');
    expect(migration).toContain('public.can_access_document(_document_id, _firm_id)');
    expect(migration).toContain('where id = _document_id and firm_id = _firm_id');
    expect(migration).toContain('for update');
  });

  it('rejects invalid filenames, MIME values, sizes and notes at the RPC boundary', () => {
    expect(migration).toContain('_filename is null');
    expect(migration).toContain('_mime_type is null');
    expect(migration).toContain('_file_size <= 0 or _file_size > 52428800');
    expect(migration).toContain('char_length(_version_note) > 1000');
    expect(migration).toContain('The file extension and permitted document type do not match.');
  });

  it('allows only the same document types as the trusted upload action', () => {
    for (const extension of ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf', 'txt', 'csv', 'eml', 'png', 'webp']) {
      expect(migration).toContain(`extension = '${extension}'`);
    }
    expect(migration).toContain("extension in ('jpg','jpeg')");
    expect(migration).toContain("extension in ('tif','tiff')");
    expect(migration).not.toMatch(/substring\(clean_name from '\\\\\./);
    expect(migration).toContain('set search_path = pg_catalog, public, pg_temp');
    expect(migration).toContain("extension := lower(substring(clean_name from '\\.([^.]+)$'));");
    expect(migration).not.toMatch(/substring\\(clean_name from '\\\\\\./);
  });
});
