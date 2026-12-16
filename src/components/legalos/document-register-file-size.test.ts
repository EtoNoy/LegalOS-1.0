import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);

describe('Document register file-size visibility', () => {
  it('includes file size as a configurable register column', () => {
    expect(source).toContain("{ key: 'fileSize', label: 'File size' }");
    expect(source).toContain('{visibleDocumentColumns.fileSize && <th>File size</th>}');
    expect(source).toContain('formatDocumentFileSize(doc.file_size)');
  });

  it('supports sorting by stored file size without treating unknown sizes as zero', () => {
    expect(source).toContain("if (a.file_size == null) return 1;");
    expect(source).toContain("if (b.file_size == null) return -1;");
    expect(source).toContain("return a.file_size - b.file_size || a.name.localeCompare(b.name);");
    expect(source).toContain('<option value="size">File size</option>');
  });

  it('shows a size-unavailable state instead of inventing a value', () => {
    expect(source).toContain("doc.file_size == null ? '—' : formatDocumentFileSize(doc.file_size)");
    expect(source).toContain("doc.file_size == null ? 'Size unavailable' : formatDocumentFileSize(doc.file_size)");
  });
});
