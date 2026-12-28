import { strToU8, zipSync } from "fflate";
import { extract, fileLimit } from "./extract.ts";

function docx(xml: string): Uint8Array {
  return zipSync({ "word/document.xml": strToU8(xml) });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("extracts only visible main-story paragraphs from DOCX", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:r><w:t>Client statement</w:t></w:r></w:p>
        <w:p><w:del><w:r><w:t>deleted text</w:t></w:r></w:del><w:r><w:t>Current version</w:t></w:r></w:p>
      </w:body>
    </w:document>`;
  const result = extract(docx(xml), "statement.docx");
  assert(result.length === 2, "Expected two main-story paragraphs");
  assert(result[0] === "Client statement", "First paragraph was not preserved");
  assert(result[1] === "Current version", "Deleted text must not enter the index");
});

Deno.test("rejects DOCX stories that expand beyond the decompressed limit", () => {
  const expandedText = "x".repeat(2 * fileLimit + 1);
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${expandedText}</w:t></w:r></w:p></w:body></w:document>`;
  const archive = docx(xml);
  assert(archive.length <= fileLimit, "Test fixture should fit the compressed upload limit");
  let rejected = false;
  try {
    extract(archive, "expanded.docx");
  } catch (error) {
    rejected = error instanceof Error && error.message.includes("Expanded DOCX story");
  }
  assert(rejected, "Expanded DOCX story must be rejected at the explicit output limit");
});

Deno.test("rejects DOCX archives with excessive entry counts", () => {
  const files: Record<string, Uint8Array> = {
    "word/document.xml": strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Safe</w:t></w:r></w:p></w:body></w:document>'),
  };
  for (let index = 0; index < 4096; index++) files[`ignored/${index}`] = new Uint8Array();
  const archive = zipSync(files);
  assert(archive.length <= fileLimit, "Test archive should fit the compressed upload limit");
  let rejected = false;
  try {
    extract(archive, "many-entries.docx");
  } catch (error) {
    rejected = error instanceof Error && error.message.includes("too many entries");
  }
  assert(rejected, "DOCX archive entry count must be bounded");
});

Deno.test("rejects DTD-bearing DOCX XML", () => {
  const xml = `<!DOCTYPE w:document [<!ENTITY x "unsafe">]><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>&x;</w:t></w:r></w:p></w:body></w:document>`;
  let rejected = false;
  try {
    extract(docx(xml), "doctype.docx");
  } catch {
    rejected = true;
  }
  assert(rejected, "DTD-bearing document must not be indexed");
});
