import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { passages, windowBatch } from "../../../../supabase/functions/matter-index/passages";
import { pdfPages } from "./pdf.server";

it("keeps hosted PDF passages on one page and rejects incomplete text layers", async () => {
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Witness statement");
  doc.addPage().drawText("Second account");
  const read = async () => passages(await pdfPages(await doc.save(), AbortSignal.timeout(5000)));
  expect(await read()).toEqual([
    { body: "Witness statement", page: 1 },
    { body: "Second account", page: 2 },
  ]);
  doc.addPage();
  await expect(read()).rejects.toThrow("empty");
});

it("preserves Unicode across overlapping chunks and enforces the publication limit", () => {
  const text = "a".repeat(899) + "📑" + "b".repeat(799);
  const parts = passages([text]);
  expect(parts.map((p) => p.body)).toEqual([text.slice(0, 899), text.slice(800)]);
  expect(() => passages(Array(513).fill("page"))).toThrow("too_large");
  expect(() => passages([])).toThrow("empty");
});

it("keeps page identities across batch boundaries even with repeated text", () => {
  const pages = passages(["a".repeat(1701), "Hearing notice", "Hearing notice"]);
  expect(pages.map((p) => p.page)).toEqual([1, 1, 1, 2, 3]);
  expect(pages.slice(2, 4)[1]).toEqual({ body: "Hearing notice", page: 2 });
});

it("resumes dense pages at the final lease and rejects invalid cursors", () => {
  const text = "a".repeat(1900);
  const first = windowBatch([text], 7999, 0, 8000, 7998, 2);
  expect(first.batch.map((p) => p.pageEnd)).toEqual([false, false]);
  const end = windowBatch([text, "last"], 7999, 2, 8000, 8000, 16);
  expect(end.batch.map((p) => p.page)).toEqual([7999, 8000]);
  expect(end.more).toBe(false);
  expect(() => windowBatch([text], 7999, 3, 8000, 8001, 1)).toThrow();
});

it("stops before scans and refuses to publish a truncated file", () => {
  expect(windowBatch(["one", " ", "three"], 1, 0, 3, 0, 16)).toMatchObject({
    batch: [{ page: 1 }],
    more: true,
  });
  expect(windowBatch(["last"], 8000, 0, 8000, 63999, 1).more).toBe(false);
  expect(() => windowBatch(["one"], 7999, 0, 8000, 63999, 1)).toThrow("too_large");
});

it("keeps hosted and on-demand page boundaries separate", async () => {
  const { readPdf } = await import("../../../../supabase/functions/matter-index/pdf");
  const doc = await PDFDocument.create();
  for (let i = 0; i < 200; i++) doc.addPage();
  doc.addPage().drawText("Late witness");
  const bytes = await doc.save();
  const signal = AbortSignal.timeout(10000);
  await expect(readPdf(bytes.slice(), signal, 201, 16)).resolves.toMatchObject({
    count: 201,
    pages: ["Late witness"],
  });
  await expect(pdfPages(bytes.slice(), signal)).rejects.toThrow("Too many pages");
  await expect(readPdf(bytes, signal, 8001)).rejects.toThrow("Invalid page");
  await expect(readPdf(bytes, signal, 1, 129)).rejects.toThrow("Invalid page");
});

it("reads past a leading scan only on opt-in and trims it before digital reuse", async () => {
  const { readPdf } = await import("../../../../supabase/functions/matter-index/pdf");
  const { afterScan } = await import("../../../../supabase/functions/matter-index/passages");
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage().drawText("Digital account");
  doc.addPage();
  doc.addPage().drawText("Later account");
  const bytes = await doc.save();
  const signal = AbortSignal.timeout(10000);
  expect((await readPdf(bytes.slice(), signal, 1, 4)).pages).toEqual([""]);
  const { pages } = await readPdf(bytes.slice(), signal, 1, 4, true);
  expect(pages).toEqual(["", "Digital account", ""]);
  pages[0] = "Scanned evidence";
  expect(afterScan(pages, false)).toBeNull();
  expect(afterScan(pages, true)?.slice(1)).toEqual(["Digital account"]);
  expect(afterScan(["OCR", "", "later"], true)).toBeNull();
});
