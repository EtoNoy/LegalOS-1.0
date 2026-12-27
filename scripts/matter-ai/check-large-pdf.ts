// Exercise the actual hosted PDF window, rendering and OCR without uploading a file.
import assert from "node:assert/strict";
import { recognise } from "../../supabase/functions/matter-index/ocr.ts";
import { hostedPdfLimit, readPdf } from "../../supabase/functions/matter-index/pdf.ts";
import { windowBatch } from "../../supabase/functions/matter-index/passages.ts";

const bytes = await Deno.readFile(Deno.args[0]!);
assert.ok(bytes.length > 1024 * 1024 && bytes.length <= hostedPdfLimit);
const scans: number[] = [];
let offset = 0;
let leases = 0;
while (offset < 8000) {
  leases++;
  const page = offset + 1;
  const { pages, count } = await readPdf(bytes.slice(), AbortSignal.timeout(15000), page, 16);
  assert.equal(count, 8000);
  if (!pages[0]!.trim()) {
    scans.push(page);
    pages[0] = (await recognise(bytes, [page - 1]))[0]!.trim();
  }
  const result = windowBatch(pages, page, 0, count, offset, 16);
  for (const part of result.batch) {
    const label = scans.includes(offset + 1) ? "Witness statement" : "Synthetic attendance";
    offset++;
    assert.deepEqual(part, { page: offset, body: label + " page " + offset, pageEnd: true });
  }
  assert.equal(result.more, offset !== 8000);
  if (leases % 50 === 0) console.log(leases, offset);
}
assert.deepEqual(scans, [4, 22, 4000, 8000]);
assert.equal(offset, 8000);
console.log(
  "PASS",
  leases,
  "leases, 8000 pages including four real scans and a scanned final page",
);
