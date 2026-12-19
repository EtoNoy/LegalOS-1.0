import { PDFDocument, PDFName, StandardFonts, rgb, degrees } from "pdf-lib";
import { type Entry, pageNumbers, checkSelection } from "./brief";
export async function buildBrief(
  title: string,
  instructions: string,
  entries: Entry[],
  read: (entry: Entry) => Promise<ArrayBuffer>,
  signal: AbortSignal,
) {
  checkSelection(entries, entries);
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.08, 0.17, 0.27),
    accent = rgb(0.02, 0.41, 0.4);
  const sheet = () => pdf.addPage([595, 842]);
  const cover = sheet(),
    index = sheet();
  function wrap(value: string, size: number, width: number) {
    const lines: string[] = [];
    for (const paragraph of value.replaceAll("\r", "").replaceAll("\t", " ").split("\n")) {
      let line = "";
      for (const word of paragraph.split(" ")) {
        if (normal.widthOfTextAtSize(word, size) > width)
          throw Error("Shorten long words in the title or instructions.");
        if (normal.widthOfTextAtSize(line + " " + word, size) > width) {
          lines.push(line);
          line = "";
        }
        line += (line ? " " : "") + word;
      }
      lines.push(line);
    }
    return lines;
  }
  for (const page of [cover, index]) {
    page.drawText("LEGALOS    /    CONFIDENTIAL WORKING COPY", {
      x: 44,
      y: 783,
      size: 10,
      font: bold,
      color: accent,
    });
    page.drawLine({ start: { x: 44, y: 764 }, end: { x: 551, y: 764 }, color: accent });
  }
  cover.drawText("Brief to counsel", { x: 44, y: 707, size: 32, font: bold, color: ink });
  let y = 665;
  for (const line of wrap(title, 16, 500)) {
    cover.drawText(line, { x: 44, y, size: 16, font: normal, color: ink });
    y -= 21;
  }
  cover.drawText("INSTRUCTIONS", { x: 44, y: y - 24, font: bold, size: 11, color: accent });
  y -= 51;
  for (const line of wrap(instructions.trim() || "No instructions supplied.", 11, 500)) {
    if (y < 115) throw Error("Shorten instructions to fit the cover.");
    cover.drawText(line, { x: 44, y, font: normal, size: 11, color: ink });
    y -= 16;
  }
  cover.drawText(
    "Check against original files before use. This copy does not authenticate signatures.",
    { x: 44, y: 69, font: normal, size: 10, color: ink },
  );
  index.drawText("Exhibit index", { x: 44, y: 709, size: 26, font: bold, color: ink });
  index.drawText("ITEM        TITLE AND SOURCE VERSION", {
    x: 44,
    y: 670,
    font: bold,
    size: 10,
    color: accent,
  });
  index.drawText("PAGES", { x: 503, y: 670, font: bold, size: 10, color: accent });
  for (const [i, e] of entries.entries()) {
    signal.throwIfAborted();
    const label = e.label.trim() + "  /  v" + e.version;
    if (normal.widthOfTextAtSize(label, 11) > 400)
      throw Error("Shorten exhibit title " + (i + 1) + ".");
    const bytes = await read(e);
    signal.throwIfAborted();
    const source = await PDFDocument.load(bytes);
    const numbers = pageNumbers(e.pages, source.getPageCount());
    const start = pdf.getPageCount() + 1,
      end = start + numbers.length - 1;
    if (end > 252) throw Error("Choose at most 250 source pages.");
    for (const n of numbers) {
      signal.throwIfAborted();
      const original = source.getPage(n - 1);
      const { width: w, height: h, x, y: bottom } = original.getCropBox();
      const angle = ((original.getRotation().angle % 360) + 360) % 360;
      if (
        original.node.Annots()?.size() ||
        !Number.isFinite(w + h + x + bottom) ||
        w <= 0 ||
        h <= 0 ||
        angle % 90 ||
        original.node.has(PDFName.of("UserUnit"))
      )
        throw Error(
          "Use a flattened standard PDF without annotations or form fields for exhibit " +
            (i + 1) +
            ".",
        );
      const page = sheet();
      if (original.node.Contents()) {
        const embedded = await pdf.embedPage(original, {
          left: x,
          bottom,
          right: x + w,
          top: bottom + h,
        });
        const width = angle % 180 ? h : w,
          height = angle % 180 ? w : h;
        const s = Math.min(563 / width, 776 / height);
        page.drawPage(embedded, {
          x: (595 - width * s) / 2 + (angle >= 180 ? width * s : 0),
          y: 45 + (776 - height * s) / 2 + (angle === 90 || angle === 180 ? height * s : 0),
          xScale: s,
          yScale: s,
          rotate: degrees(-angle),
        });
      }
      page.drawText("EXHIBIT " + (i + 1) + "    /    SOURCE PAGE " + n, {
        x: 32,
        y: 21,
        size: 9,
        font: bold,
        color: accent,
      });
    }
    const row = 642 - i * 30;
    index.drawText(String(i + 1), { x: 44, y: row, size: 11, font: bold, color: accent });
    index.drawText(label, { x: 94, y: row, size: 11, font: normal, color: ink });
    index.drawText(start === end ? String(start) : start + "–" + end, {
      x: 503,
      y: row,
      size: 11,
      font: bold,
      color: ink,
    });
    const jump = pdf.context.register(
      pdf.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [40, row - 5, 551, row + 14],
        Border: [0, 0, 0],
        Dest: [pdf.getPage(start - 1).ref, "Fit"],
      }),
    );
    index.node.addAnnot(jump);
  }
  pdf
    .getPages()
    .forEach((p, i) =>
      p.drawText(i + 1 + " / " + pdf.getPageCount(), {
        x: 506,
        y: 21,
        size: 9,
        font: bold,
        color: ink,
      }),
    );
  return pdf.save();
}
