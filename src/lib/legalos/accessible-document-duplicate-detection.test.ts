import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063654_accessible_document_duplicate_detection.sql'),
  'utf8',
);

describe('accessible document duplicate detection', () => {
  it('requires active firm membership and validates the checksum', () => {
    expect(migration).toContain('auth.uid() is null or not public.is_firm_member(_firm_id)');
    expect(migration).toContain("_content_sha256 !~ '^[0-9a-f]{64}$'");
  });

  it('returns only available exact matches the caller can access', () => {
    expect(migration).toContain("v.status = 'available'");
    expect(migration).toContain('v.content_sha256 = _content_sha256');
    expect(migration).toContain('public.can_access_document(d.id, _firm_id)');
    expect(migration).toContain('d.id is distinct from _exclude_document_id');
  });

  it('limits the result and does not expose hidden-match counts', () => {
    expect(migration).toContain('limit 10');
    expect(migration).not.toMatch(/count\s*\(/i);
    expect(migration).toContain('revoke all on function public.find_accessible_document_duplicates');
    expect(migration).toContain('to authenticated');
  });
});
