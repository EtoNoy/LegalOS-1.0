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

// The last excerpt of each physical page advances the cursor.
export function pageBatch(text: string, page: number, skip: number, last: boolean, offset: number) {
  const pieces = passages([text]);
  if (!Number.isSafeInteger(skip) || skip < 0 || skip >= pieces.length || skip > offset)
    throw new Unsupported("unsupported");
  const ends = skip + 2 >= pieces.length;
  const batch = pieces
    .slice(skip, skip + 2)
    .map(({ body }, i) => ({ body, page, pageEnd: skip + i + 1 === pieces.length }));
  const more = !last || !ends;
  if (offset + batch.length > 512 || (more && offset + batch.length === 512))
    throw new Unsupported("too_large");
  return { batch, more };
}

// A pair still costs at most two embeddings. Never advance past a scan or
// consume part of the next dense page just because it was read ahead.
export function pdfBatch(body: string, page: number, skip: number, count: number, offset: number, next?: string) {
  const first = pageBatch(body, page, skip, page === count, offset);
  if (!first.more || first.batch.length !== 1 || !next?.trim() || next.trim().length > 900) return first;
  const second = pageBatch(next, page + 1, 0, page + 1 === count, offset + 1);
  return { batch: [...first.batch, ...second.batch], more: second.more };
}
