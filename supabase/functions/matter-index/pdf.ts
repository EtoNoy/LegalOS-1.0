import { fileLimit } from "./extract.ts";

export const hostedPdfLimit = 8 * fileLimit;
export async function pdfPages(bytes: Uint8Array, signal: AbortSignal) {
  return (await readPdf(bytes, signal)).pages;
}
export async function pdfPage(bytes: Uint8Array, signal: AbortSignal, number: number) {
  if (!Number.isInteger(number) || number < 1 || number > 200) throw Error("Invalid page");
  const result = await readPdf(bytes, signal, number);
  return { text: result.pages[0]!, last: number === result.count };
}
async function readPdf(bytes: Uint8Array, signal: AbortSignal, number?: number) {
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
    for (let n = number ?? 1; n <= (number ?? pdf.numPages); n++) {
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
    }
    return { pages, count: pdf.numPages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
