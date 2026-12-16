import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);

describe('Document file overview guidance', () => {
  it('distinguishes a stored file from a filing-only record and a failed upload', () => {
    expect(source).toContain("selectedDoc.status === 'upload_failed' ? 'Upload needs attention'");
    expect(source).toContain("selectedDoc.storage_path ? 'Original file available' : 'Filing record only'");
    expect(source).toContain('This is a filing record without stored file content.');
  });

  it('only advertises inline preview for supported PDF and image formats', () => {
    expect(source).toContain("['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(selectedDoc.mime_type ?? '')");
    expect(source).toContain('A secure preview is available from the current version in Version history.');
    expect(source).toContain('This file type does not support inline preview yet.');
  });

  it('explains that a failed latest upload does not erase earlier available versions', () => {
    expect(source).toContain('The previous available version, if any, remains in version history.');
  });
});
