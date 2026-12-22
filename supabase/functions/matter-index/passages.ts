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

// A PDF lease consumes at most one physical page. Its last excerpt advances the cursor.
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
