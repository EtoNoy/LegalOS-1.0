import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { passages } from "../../../../supabase/functions/matter-index/passages";
import { pdfPages } from "./pdf.server";

it("keeps hosted PDF passages on one page and rejects incomplete text layers", async () => {
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Witness statement");
  doc.addPage().drawText("Second account");
  const read = async () => passages(await pdfPages(await doc.save(), AbortSignal.timeout(5000)));
  expect(await read()).toEqual(["Witness statement", "Second account"]);
  doc.addPage();
  await expect(read()).rejects.toThrow("empty");
});

it("preserves Unicode across overlapping chunks and enforces the publication limit", () => {
  const text = "a".repeat(899) + "📑" + "b".repeat(799);
  const parts = passages([text]);
  expect(parts).toEqual([text.slice(0, 899), text.slice(800)]);
  expect(() => passages(Array(513).fill("page"))).toThrow("too_large");
  expect(() => passages([])).toThrow("empty");
});
