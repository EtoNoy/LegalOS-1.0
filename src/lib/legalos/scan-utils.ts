import { PDFDocument } from 'pdf-lib';

/** File name for a phone scan, e.g. "Scan 2026-12-15 1432.pdf". Local time, safe characters only. */
export function scanFileName(date: Date = new Date(), label = '') {
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}`;
  const clean = label.normalize('NFKC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\.{2,}/g, '').replace(/^[ .]+/, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${clean || 'Scan'} ${stamp}.pdf`;
}

/** Scale (width, height) down so the longest side is at most maxSide. Never scales up. */
export function fitWithin(width: number, height: number, maxSide = 2000) {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function toJpegBytes(file: File, maxSide: number, quality: number): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot process photos.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('A photo could not be converted.');
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
  } finally {
    bitmap.close();
  }
}

/** Combine page photos into one PDF in the browser; nothing is sent anywhere until the person saves. */
export async function imagesToPdf(files: File[], { maxSide = 2000, quality = 0.8 } = {}) {
  if (!files.length) throw new Error('Take at least one photo.');
  const pdf = await PDFDocument.create();
  for (const file of files) {
    const { bytes, width, height } = await toJpegBytes(file, maxSide, quality);
    const image = await pdf.embedJpg(bytes);
    const page = pdf.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
  }
  return pdf.save();
}
