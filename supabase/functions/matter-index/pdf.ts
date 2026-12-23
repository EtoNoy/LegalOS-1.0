import { fileLimit } from "./extract.ts";

export const hostedPdfLimit = 8 * fileLimit;
export async function pdfPages(bytes: Uint8Array, signal: AbortSignal) {
  return (await readPdf(bytes, signal)).pages;
}
export async function pdfPage(bytes: Uint8Array, signal: AbortSignal, number: number, pair = false) {
  if (!Number.isInteger(number) || number < 1 || number > 200) throw Error("Invalid page");
  const result = await readPdf(bytes, signal, number, pair);
  return { text: result.pages[0]!, next: result.pages[1], count: result.count, last: number === result.count };
}
async function readPdf(bytes: Uint8Array, signal: AbortSignal, number?: number, pair = false) {
  if (
    bytes.length > (number ? hostedPdfLimit : fileLimit) ||
    new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-"
  )
    throw Error("Invalid PDF");
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes, {
    useWasm: false,
    useSystemFonts: false,
    verbosity: 0,
    disableFontFace: true,
    stopAtErrors: true,
  });
  try {
    if (pdf.numPages > (number ? 200 : 50) || (number && number > pdf.numPages))
      throw Error("Too many pages");
    const pages: string[] = [];
    let length = 0;
    const end = number ? Math.min(number + Number(pair), pdf.numPages) : pdf.numPages;
    for (let n = number ?? 1; n <= end; n++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(n);
      const text = await page.getTextContent();
      const parts: string[] = [];
      for (const item of text.items) {
        if ("str" in item) {
          length += item.str.length + 1;
          if (length > fileLimit) throw Error("Too much text");
          parts.push(item.str);
        }
      }
      pages.push(parts.join(" "));
      page.cleanup();
      // Leave OCR and multi-excerpt pages their full processing budget.
      if (pair && (!pages[0]!.trim() || pages[0]!.trim().length > 900)) break;
    }
    return { pages, count: pdf.numPages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
