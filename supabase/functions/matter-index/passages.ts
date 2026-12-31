export class Unsupported extends Error {}

export function passages(pages: string[]) {
  if (!pages.length) throw new Unsupported("empty");
  const pieces: { body: string; page: number }[] = [];
  for (const [index, page] of pages.entries()) {
    const text = page.trim();
    // Never silently drop a scanned or blank page from a searchable version.
    if (!text) throw new Unsupported("empty");
    // Keep the existing UTF-16 offsets without splitting a surrogate pair.
    const boundary = (i: number) => (/[\uDC00-\uDFFF]/.test(text.charAt(i)) ? i - 1 : i);
    for (let offset = 0; offset < text.length; offset += 800) {
      const body = text.slice(boundary(offset), boundary(offset + 900)).trim();
      if (body) pieces.push({ body, page: index + 1 });
      if (pieces.length > 512) throw new Unsupported("too_large");
      if (offset + 900 >= text.length) break;
    }
  }
  return pieces;
}

// A lease may stop mid-page. The database derives the next skip from committed rows.
export function windowBatch(
  pages: string[],
  first: number,
  skip: number,
  total: number,
  offset: number,
  limit: number,
) {
  const batch: { body: string; page: number; pageEnd: boolean }[] = [];
  for (const [i, text] of pages.entries()) {
    if (!text.trim()) break;
    const parts = passages([text]);
    if (skip < 0 || skip >= parts.length || skip > offset) throw new Unsupported("unsupported");
    for (let n = skip; n < parts.length && batch.length < limit; n++) {
      batch.push({ body: parts[n]!.body, page: first + i, pageEnd: n === parts.length - 1 });
    }
    if (batch.length === limit) break;
    skip = 0;
  }
  const last = batch.at(-1);
  if (!last) throw new Unsupported("empty");
  const more = last.page < total || !last.pageEnd;
  if (offset + batch.length + Number(more) > 64000) throw new Unsupported("too_large");
  return { batch, more, total, gap: null };
}

// Stop before the first scan so a later claim will render it from verified bytes.
export function textSegment(pages: string[]) {
  const end = pages.findIndex((page) => !page.trim());
  const segment = end < 0 ? pages : pages.slice(0, end);
  return segment.length && new TextEncoder().encode(JSON.stringify(segment)).length < 500000
    ? segment
    : null;
}

// The database trims one entry per completed physical page at commit.
// Use a disposable slot for the scan. Never persist OCR as digital text.
export function afterScan(pages: string[], complete: boolean) {
  if (!complete || !pages[1]?.trim()) return null;
  return textSegment(["-", ...pages.slice(1)]);
}
