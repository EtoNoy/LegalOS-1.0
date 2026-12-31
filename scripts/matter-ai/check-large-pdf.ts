// Exercise the actual hosted PDF window, rendering and OCR without uploading a file.
import assert from "node:assert/strict";
import { recognise } from "../../supabase/functions/matter-index/ocr.ts";
import { hostedPdfLimit, readPdf } from "../../supabase/functions/matter-index/pdf.ts";
import {
  afterScan,
  textSegment,
  windowBatch,
} from "../../supabase/functions/matter-index/passages.ts";

const bytes = await Deno.readFile(Deno.args[0]!);
assert.ok(bytes.length > 1024 * 1024 && bytes.length <= hostedPdfLimit);
const dense = Deno.args.includes("--dense");
const expected = dense
  ? [4, 22, ...Array.from({ length: 100 }, (_, i) => (i + 1) * 80)]
  : [4, 22, 4000, 8000];
const scans: number[] = [];
let offset = 0;
let leases = 0;
let downloads = 0;
let segment: string[] = [];
while (offset < 8000) {
  leases++;
  const page = offset + 1;
  if (!segment.length) downloads++;
  const { pages, count } = segment.length
    ? { pages: segment, count: 8000 }
    : await readPdf(bytes.slice(), AbortSignal.timeout(15000), page, 128, true);
  segment = textSegment(pages) ?? [];
  assert.equal(count, 8000);
  if (!pages[0]!.trim()) {
    scans.push(page);
    pages[0] = (await recognise(bytes, [page - 1]))[0]!.trim();
  }
  const scan = scans.at(-1) === page;
  const result = windowBatch(scan ? pages.slice(0, 1) : pages, page, 0, count, offset, 4);
  if (scan) segment = afterScan(pages, result.batch.at(-1)!.pageEnd) ?? [];
  segment = segment.slice(result.batch.filter((part) => part.pageEnd).length);
  for (const part of result.batch) {
    const label = scans.includes(offset + 1) ? "Witness statement" : "Synthetic attendance";
    offset++;
    assert.deepEqual(part, { page: offset, body: label + " page " + offset, pageEnd: true });
  }
  assert.equal(result.more, offset !== 8000);
  if (leases % 50 === 0) console.log(leases, offset);
}
assert.deepEqual(scans, expected);
assert.equal(offset, 8000);
assert.ok(downloads <= (dense ? 110 : 70));
console.log(downloads, "verified reads");
console.log(
  "PASS",
  leases,
  "leases, 8000 pages including " + scans.length + " real scans and a scanned final page",
);
