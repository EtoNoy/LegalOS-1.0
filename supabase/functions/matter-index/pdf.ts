import { fileLimit } from "./extract.ts";

export const hostedPdfLimit = 24 * fileLimit;
export async function pdfPages(bytes: Uint8Array, signal: AbortSignal) {
  return (await readPdf(bytes, signal)).pages;
}
export async function readPdf(bytes: Uint8Array, signal: AbortSignal, number?: number, window = 1) {
  if (
    number !== undefined &&
    (!Number.isInteger(number) ||
      number < 1 ||
      number > 8000 ||
      !Number.isInteger(window) ||
      window < 1 ||
      window > 128)
  )
    throw Error("Invalid page range");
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
    if (pdf.numPages > (number ? 8000 : 50) || (number && number > pdf.numPages))
      throw Error("Too many pages");
    const pages: string[] = [];
    let length = 0;
    const end = number ? Math.min(number + window - 1, pdf.numPages) : pdf.numPages;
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
      if (number && (!pages.at(-1)!.trim() || length >= Math.min(window * 900, 96000))) break;
    }
    return { pages, count: pdf.numPages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
