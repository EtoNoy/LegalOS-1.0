// Run with the synthetic mixed PDF described in docs/MATTER-AI-HOSTED.md.
// This exercises real PDF rendering and English OCR without database access.
import assert from "node:assert/strict";
import { recognise } from "../../supabase/functions/matter-index/ocr.ts";
import { pdfPages } from "../../supabase/functions/matter-index/pdf.ts";
import { passages } from "../../supabase/functions/matter-index/passages.ts";

const bytes = await Deno.readFile(Deno.args[0]!);
const pages = await pdfPages(bytes.slice(), AbortSignal.timeout(10000));
assert.equal(pages.length, 2);
assert.match(pages[0]!, /09:00/);
assert.equal(pages[1]!.trim(), "");
await assert.rejects(recognise(bytes, [0, 1, 2, 3]), /too_large/);
assert.deepEqual(await recognise(bytes, []), []);
const [text] = await recognise(bytes, [1]);
assert.match(text!, /TEST-420/);
assert.match(text!, /09:45/);
pages[1] = text!;
assert.deepEqual(
  passages(pages).map((part) => part.page),
  [1, 2],
);
console.log("PASS mixed PDF, OCR bounds, recognised reference, time and page identity");
