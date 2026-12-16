import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);

describe('Failed document cleanup recovery UI', () => {
  it('keeps cleanup available when the storage object was removed but its audit record may be missing', () => {
    expect(source).toContain("version.status === 'failed' && version.can_cleanup ?");
    expect(source).not.toContain("version.status === 'failed' && version.can_cleanup && !version.storage_cleaned_at");
    expect(source).toContain("version.storage_cleaned_at ? 'Complete cleanup record' : 'Remove failed upload'");
    expect(source).toContain("toast.success('Failed upload cleanup completed.')");
  });
});
