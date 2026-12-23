// Local extraction and cursor test. Does not contact a database or submit document text.
import assert from "node:assert/strict";
import { recognise } from "../../supabase/functions/matter-index/ocr.ts";
import { hostedPdfLimit, pdfPage } from "../../supabase/functions/matter-index/pdf.ts";
import { pdfBatch } from "../../supabase/functions/matter-index/passages.ts";

const bytes = await Deno.readFile(Deno.args[0]!);
assert.ok(bytes.length > 1024 * 1024 && bytes.length <= hostedPdfLimit);
const scans: number[] = [];
let offset = 0;
let leases = 0;
while (offset < 200) {
  leases++;
  const page = offset + 1;
  const { text, next, count } = await pdfPage(bytes.slice(), AbortSignal.timeout(10000), page, true);
  let body = text.trim();
  if (!body) {
    scans.push(page);
    body = (await recognise(bytes, [page - 1]))[0]!.trim();
  }
  const result = pdfBatch(body, page, 0, count, offset, next);
  for (const part of result.batch) {
    const label = scans.includes(offset + 1) ? "Witness statement" : "Synthetic attendance";
    offset++;
    assert.deepEqual(part, { page: offset, body: label + " page " + offset, pageEnd: true });
  }
  assert.equal(result.more, offset !== 200);
}
assert.equal(leases, 103);
console.log("PDF leases:", leases);
assert.deepEqual(scans, [4, 22, 51, 200]);
assert.equal(offset, 200);
console.log("PASS 200 pages including four real scans and a scanned final page");
