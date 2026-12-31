import { analyseBundle } from "@/lib/legalos/ai/bundle-analysis";
import { getDocument } from "unpdf/pdfjs";
import {
  findBundle,
  type BundleRequest,
  type BundleResponse,
} from "@/lib/legalos/ai/bundle-search";
const send = (message: BundleResponse) => self.postMessage(message);
const pages: string[] = [];
async function load(file: File) {
  if (file.size > 128 * 1024 * 1024 || !file.size) throw Error();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw Error();
  const task = getDocument({
    data: bytes,
    useWasm: false,
    useWorkerFetch: false,
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: true,
    verbosity: 0,
  });
  const gaps: number[] = [];
  let length = 0;
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 8000) throw Error();
    for (let n = 1; n <= pdf.numPages; n++) {
      let text = "";
      try {
        const page = await pdf.getPage(n);
        try {
          const content = await page.getTextContent();
          text = content.items
            .map((item) => ("str" in item ? item.str : ""))
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
        } finally {
          page.cleanup();
        }
      } catch {
        text = "";
      }
      if (!text) gaps.push(n);
      length += text.length;
      if (length > 48000000 || text.length > 200000) throw Error();
      pages.push(text);
      if (n === 1 || n % 25 === 0) send({ type: "progress", done: n, total: pdf.numPages });
    }
  } finally {
    await task.destroy();
  }
  send({ type: "ready", total: pages.length, gaps });
}
self.onmessage = (event: MessageEvent<BundleRequest>) => {
  const req = event.data;
  if ("file" in req)
    void load(req.file).catch(() => {
      pages.length = 0;
      send({
        type: "error",
        message: "Could not read the PDF. Check encryption, page count and file or text size.",
      });
    });
  else if ("analyse" in req) send({ type: "analysis", ...analyseBundle(pages) });
  else if ("query" in req)
    send({ type: "result", ...findBundle(pages, req.query, req.phrase, req.offset, req.related) });
  else if ("page" in req) send({ type: "page", page: req.page, text: pages[req.page - 1] ?? "" });
};
