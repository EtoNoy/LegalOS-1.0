import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { passages } from "../../../../supabase/functions/matter-index/passages";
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

it("resumes a dense page and advances only after its last excerpt", async () => {
  const { pageBatch } = await import("../../../../supabase/functions/matter-index/passages");
  const text = "A".repeat(1900);
  const first = pageBatch(text, 55, 0, false, 54);
  expect(first.batch.map((p) => p.pageEnd)).toEqual([false, false]);
  const last = pageBatch(text, 55, 2, true, 56);
  expect(last).toMatchObject({ more: false, batch: [{ page: 55, pageEnd: true }] });
  expect(() => pageBatch(text, 55, 3, false, 57)).toThrow();
  expect(() => pageBatch(text, 55, 0, false, 510)).toThrow("too_large");
});
it("allows page 200 for hosted processing and preserves the smaller on-demand limit", async () => {
  const { pdfPage } = await import("../../../../supabase/functions/matter-index/pdf");
  const doc = await PDFDocument.create();
  for (let i = 0; i < 199; i++) doc.addPage();
  doc.addPage().drawText("Final witness");
  const bytes = await doc.save();
  const signal = AbortSignal.timeout(10000);
  await expect(pdfPage(bytes.slice(), signal, 200)).resolves.toEqual({
    last: true,
    text: "Final witness",
  });
  await expect(pdfPages(bytes.slice(), signal)).rejects.toThrow("Too many pages");
  doc.addPage();
  await expect(pdfPage(await doc.save(), signal, 1)).rejects.toThrow("Too many pages");
});
