// Smoke-test the production Vite assets with Node's worker transport.
// Run from the repository root after bun run build.
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { PDFDocument } from "pdf-lib";

const assets = new URL("../.output/public/assets/", import.meta.url);
if (!isMainThread) {
  globalThis.self = globalThis;
  globalThis.postMessage = (message, options) => parentPort.postMessage(message, options?.transfer);
  await import(workerData);
  parentPort.on("message", (data) => globalThis.onmessage({ data }));
} else {
  globalThis.Worker = class {
    constructor(url) {
      assert.match(url.pathname, /^\/assets\/brief\.worker-[\w-]+\.js$/);
      this.thread = new Worker(new URL(import.meta.url), {
        workerData: new URL(url.pathname.slice(8), assets).href,
      });
      this.thread.on("message", (data) => this.onmessage({ data }));
      this.thread.on("error", (error) => this.onerror(error));
    }
    postMessage(data, transfer) {
      this.thread.postMessage(data, transfer);
    }
    terminate() {
      void this.thread.terminate();
    }
  };
  const files = (await readdir(assets)).filter((name) => /^brief-assembly-.*\.js$/.test(name));
  assert.equal(files.length, 1);
  const { assembleBrief } = await import(new URL(files[0], assets));
  const source = await PDFDocument.create();
  source.addPage().drawText("Synthetic exhibit");
  const bytes = await source.save();
  const entry = {
    id: "a",
    version: 1,
    versionId: "v",
    name: "Example.pdf",
    label: "Exhibit",
    pages: "",
    size: bytes.length,
  };
  const run = (content) =>
    assembleBrief(
      "Example",
      "Sample instructions",
      [entry, { ...entry, id: "b" }],
      async () => content.slice().buffer,
      AbortSignal.timeout(15000),
    );
  const result = await PDFDocument.load(await run(bytes));
  assert.equal(result.getPageCount(), 4);
  assert.equal(result.getPage(1).node.Annots().size(), 2);
  await assert.rejects(run(new Uint8Array(bytes.length)), /Unsupported brief content/);
  console.log("Production worker assembled two exhibits and rejected malformed input.");
}
