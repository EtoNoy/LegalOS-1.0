// Run after bun run build. No uploaded files, external services or credentials.
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { PDFDocument, StandardFonts } from "pdf-lib";

if (!isMainThread) {
  globalThis.self = globalThis;
  globalThis.postMessage = (data) => parentPort.postMessage(data);
  await import(workerData);
  parentPort.on("message", (data) => globalThis.onmessage({ data }));
} else {
  const assets = new URL("../../.output/public/assets/", import.meta.url);
  const names = (await readdir(assets)).filter((name) => /^bundle\.worker-.*\.js$/.test(name));
  assert.equal(names.length, 1);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 8000; i++) {
    const page = pdf.addPage();
    if (i === 2777) continue;
    const special = {
      1: "Notice N7 sent on 4 May 2026.",
      4000: "Notice N7 received on 7 May 2026.",
      7999: "The girlfriend struck her boyfriend during their daughter’s handover.",
      8000: "Notice N7 received on 2 May 2026.",
    };
    page.drawText((special[i] ?? "File note.") + " Ref AX" + i + ".", {
      x: 40,
      y: 700,
      font,
      size: 12,
    });
  }
  const file = new Blob([await pdf.save()], { type: "application/pdf" });
  const worker = new Worker(new URL(import.meta.url), {
    workerData: new URL(names[0], assets).href,
  });
  const request = (message) =>
    new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Bundle worker timeout")), 120000);
      function receive(result) {
        if (!result.type || result.type === "progress") return;
        clearTimeout(timeout);
        worker.off("message", receive);
        worker.off("error", reject);
        resolve(result);
      }
      worker.on("message", receive);
      worker.once("error", reject);
      worker.postMessage(message);
    });
  try {
    assert.deepEqual(await request({ file }), { type: "ready", total: 8000, gaps: [2777] });
    const hit = await request({ query: "Where is AX8000?", phrase: false, offset: 0 });
    assert.deepEqual(
      hit.hits.map((h) => h.page),
      [8000],
    );
    const related = await request({
      query: "gf hitting bf about their child",
      phrase: false,
      related: true,
      offset: 0,
    });
    assert.equal(related.hits[0].page, 7999);
    assert.match(related.hits[0].cue, /Same role order/);
    const check = await request({ analyse: true });
    assert.equal(check.accountCount, 3);
    assert.deepEqual(check.skipped, []);
    for (const s of ["[P1]", "[P4000]", "[P8000]", "Receipt precedes dispatch"])
      assert.ok(check.report.includes(s));
    console.log("8,000 pages checked, gap reported and cross-page discrepancy located.");
  } finally {
    await worker.terminate();
  }
}
