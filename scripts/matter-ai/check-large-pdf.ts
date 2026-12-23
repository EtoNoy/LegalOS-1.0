// Local extraction and cursor test. Does not contact a database or submit document text.
import assert from "node:assert/strict";
import { recognise } from "../../supabase/functions/matter-index/ocr.ts";
import { hostedPdfLimit, pdfPage } from "../../supabase/functions/matter-index/pdf.ts";
import { pageBatch } from "../../supabase/functions/matter-index/passages.ts";

const bytes = await Deno.readFile(Deno.args[0]!);
assert.ok(bytes.length > 1024 * 1024 && bytes.length <= hostedPdfLimit);
const scans: number[] = [];
let offset = 0;
for (let page = 1; page <= 200; page++) {
  const { text, last } = await pdfPage(bytes.slice(), AbortSignal.timeout(10000), page);
  let body = text.trim();
  if (!body) {
    scans.push(page);
    body = (await recognise(bytes, [page - 1]))[0]!.trim();
  }
  const result = pageBatch(body, page, 0, last, offset);
  const label = text.trim() ? "Synthetic attendance" : "Witness statement";
  assert.deepEqual(result.batch, [{ page, body: label + " page " + page, pageEnd: true }]);
  assert.equal(result.more, page !== 200);
  offset += result.batch.length;
}
assert.deepEqual(scans, [4, 22, 51, 200]);
assert.equal(offset, 200);
console.log("PASS 200 pages including four real scans and a scanned final page");
