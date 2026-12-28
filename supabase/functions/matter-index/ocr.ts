import { createCachedAssetLoader, readBoundedAsset } from "./assets.ts";
import { PDFiumLibrary } from "npm:@hyzyla/pdfium@3.0.1";
import { createOCREngine } from "npm:tesseract-wasm@0.11.0";
import { gunzipSync } from "fflate";
import { Unsupported } from "./passages.ts";

// Fixed software assets only. No document content or IDs are sent.
async function asset(path: string, expected: string) {
  const response = await fetch("https://cdn.jsdelivr.net/npm/" + path, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const bytes = await readBoundedAsset(response);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  if (digest !== expected) throw Error("OCR asset integrity");
  return bytes;
}
export async function recognise(bytes: Uint8Array, indices: number[]) {
  if (!indices.length) return [];
  if (indices.length > 3) throw new Unsupported("too_large");
const loadRuntimeAssets = createCachedAssetLoader(async () => {
  const [renderer, core, model] = await Promise.all([
    asset(
      "@hyzyla/pdfium@3.0.1/dist/pdfium.wasm",
      "beeaf5bbff216d555fecec7cd486072838c4632a2272d31b52ef1fd05008fe7c",
    ),
    asset(
      "tesseract-wasm@0.11.0/dist/tesseract-core.wasm",
      "3822dc6ee83d507f2bd2f83b97a3dd5dabf3ea71a9836d951602c9054615137e",
    ),
    asset(
      "@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
      "45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91",
    ),
  ]);
  return { renderer, core, model };
});

export async function recognise(bytes: Uint8Array, indices: number[]) {
  if (!indices.length) return [];
  if (indices.length > 3) throw new Unsupported("too_large");
  const { renderer, core, model } = await loadRuntimeAssets();
  const pdf = await PDFiumLibrary.init({ wasmBinary: renderer });
  try {
    const doc = await pdf.loadDocument(bytes);
    try {
      const engine = await createOCREngine({ wasmBinary: core });
      try {
        engine.loadModel(gunzipSync(model));
        const results: string[] = [];
        for (const i of indices) {
          const page = doc.getPage(i);
          const { originalWidth: w, originalHeight: h } = page.getOriginalSize();
          if (!(w > 0 && h > 0 && w <= 3600 && h <= 3600)) throw new Unsupported("too_large");
          const scale = Math.min(2.5, 2000 / Math.max(w, h), Math.sqrt(2000000 / (w * h)));
          const { width, height, data } = await page.render({
            scale,
            colorSpace: "RGBA",
            transparent: false,
          });
          engine.loadImage({ width, height, data: new Uint8ClampedArray(data) } as Parameters<
            typeof engine.loadImage
          >[0]);
          const text = engine.getText().trim();
          engine.clearImage();
          if (!text) throw new Unsupported("empty");
          results.push(text);
        }
        return results;
      } finally {
        engine.destroy();
      }
    } finally {
      doc.destroy();
    }
  } finally {
    pdf.destroy();
  }
}
