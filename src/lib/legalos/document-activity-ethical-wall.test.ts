import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const auditMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063327_document_activity_audit.sql'),
  'utf8',
);
const ethicalWallMigration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063340_matter_ethical_walls.sql'),
  'utf8',
);

describe('Document activity ethical-wall protection', () => {
  it('keeps the ordinary firm-membership read policy constrained by a restrictive matter-access policy', () => {
    expect(auditMigration).toContain('create policy "Firm members can read document activity"');
    expect(ethicalWallMigration).toContain('create policy "Document activity ethical wall"');
    expect(ethicalWallMigration).toContain('on public.document_activity as restrictive for all to authenticated');
    expect(ethicalWallMigration).toContain('using (public.can_access_document(document_id, firm_id))');
  });

  it('checks the parent document rather than trusting activity-row firm identifiers alone', () => {
    expect(ethicalWallMigration).toContain('public.can_access_document(document_id, firm_id)');
    expect(ethicalWallMigration).toContain('public.can_access_matter(d.matter_id)');
  });
});
