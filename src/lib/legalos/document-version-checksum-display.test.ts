import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const functions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');

describe('Document version integrity fingerprints', () => {
  it('loads the recorded digest with version history', () => {
    const handler = functions.slice(
      functions.indexOf('export const getFirmDocumentVersions'),
      functions.indexOf('export const createFirmDocumentVersion'),
    );
    expect(handler).toContain('storage_cleaned_at,content_sha256');
  });

  it('labels the digest as client-calculated and does not imply server verification', () => {
    expect(workspace).toContain('version.content_sha256');
    expect(workspace).toContain('client-calculated, not server-verified');
    expect(workspace).toContain('<code>{version.content_sha256}</code>');
  });
});
