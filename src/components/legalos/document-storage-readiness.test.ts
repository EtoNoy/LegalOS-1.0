import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);

describe('Document storage readiness messaging', () => {
  it('asks administrators to verify the complete storage setup without claiming a migration is unapplied', () => {
    expect(source).toContain('Verify that all document-storage migrations, the private bucket and access policies are configured in Supabase');
    expect(source).toContain('Setup verification required');
    expect(source).not.toContain('Migration required');
  });
});
