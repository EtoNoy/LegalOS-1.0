import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(
  resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'),
  'utf8',
);
const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

describe('Document detail preview lifecycle', () => {
  it('clears a previous secure preview before opening another document', () => {
    expect(source).toContain('setPreviewedDocument(null); setSelectedDoc(doc);');
    expect(source).toContain('setPreviewedDocument(null); setSelectedDoc(document);');
    expect(source).toContain('setPreviewedDocument(null);\n      setSelectedDoc(match);');
  });

  it('clears the preview when the document detail panel is closed', () => {
    expect(source).toContain('setSelectedDoc(null); setPreviewedDocument(null);');
  });

  it('identifies the exact version and whether a preview is historical or current', () => {
    expect(source).toContain('const previewedVersion = previewedDocument ? documentVersions.find(version => version.id === previewedDocument.versionId) : undefined;');
    expect(source).toContain("previewedVersion.is_current ? 'Current version' : 'Historical version'");
    expect(source).toContain('formatDocumentDate(previewedVersion.uploaded_at, true)');
  });

  it('keeps version actions usable on narrow screens', () => {
    expect(styles).toContain('.document-version-row { flex-direction:column; align-items:stretch;');
    expect(styles).toContain('.document-version-row-actions { display:grid; grid-template-columns:1fr; }');
  });
});
