import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217220000_document_matter_integrity_metadata.sql'),
  'utf8',
);
const workspace = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);
const functions = readFileSync(
  resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'),
  'utf8',
);

describe('RLS-aware document matter integrity metadata', () => {
  it('returns matter relationship fields in the existing keyset document page', () => {
    expect(migration).toContain('m.client_id as matter_client_id');
    expect(migration).toContain('(m.id is not null) as matter_exists');
    expect(migration).toContain('matterIntegrityMetadataAvailable');
    expect(migration).toContain('security invoker');
    expect(migration).toContain('public.can_access_document(d.id, d.firm_id)');
  });

  it('joins matters only through the same firm and relies on RLS for visible rows', () => {
    expect(migration).toContain('left join public.matters m');
    expect(migration).toContain('m.id = d.matter_id');
    expect(migration).toContain('m.firm_id = d.firm_id');
    expect(migration).not.toMatch(/security definer/i);
    expect(migration).not.toMatch(/service_role/i);
  });

  it('exposes an explicit capability marker and keeps the legacy matter-directory fallback', () => {
    expect(functions).toContain('matterIntegrityMetadataAvailable: payload.matterIntegrityMetadataAvailable === true');
    expect(workspace).toContain('page.matterIntegrityMetadataAvailable');
    expect(workspace).toContain('hasMatterIntegrityMetadata || (!mattersQuery.isPending');
  });

  it('uses server-returned relationship metadata for record checks', () => {
    expect(workspace).toContain('typeof doc.matter_exists === \'boolean\'');
    expect(workspace).toContain('doc.matter_client_id ?? null');
    expect(workspace).toContain('hasServerMatterMetadata ? doc.matter_exists');
    expect(workspace).not.toContain('loadAllRelationshipRecords(needsMatterRelationshipReview)');
  });
});
