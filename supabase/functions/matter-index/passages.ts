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
