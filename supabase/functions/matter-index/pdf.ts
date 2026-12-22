import { fileLimit } from "./extract.ts";

export async function pdfPages(bytes: Uint8Array, signal: AbortSignal) {
  if (bytes.length > fileLimit || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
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
    if (pdf.numPages > 50) throw Error("Too many pages");
    const pages: string[] = [];
    let length = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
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
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
