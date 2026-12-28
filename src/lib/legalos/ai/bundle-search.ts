export type BundleHit = { page: number; quote: string; matches: number };
export type BundleRequest =
  | { analyse: true }
  | { file: File }
  | { query: string; phrase: boolean; offset: number }
  | { page: number };
export type BundleResponse =
  | ({ type: "analysis" } & ReturnType<typeof import("./bundle-analysis").analyseBundle>)
  | { type: "progress"; done: number; total: number }
  | { type: "ready"; total: number; gaps: number[] }
  | { type: "result"; hits: BundleHit[]; count: number; offset: number }
  | { type: "error"; message: string }
  | { type: "page"; page: number; text: string };
const stop = new Set(
  "what who how where when why was were are does did this with from the and for that which have has into about please document".split(
    " ",
  ),
);
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export function findBundle(pages: string[], query: string, phrase: boolean, offset: number) {
  const text = query.trim().toLowerCase().replace(/\s+/g, " ");
  const tokens = new Set(words(text).filter((w) => !stop.has(w)));
  const results: BundleHit[] = [];
  if (text && (phrase || tokens.size))
    pages.forEach((page, i) => {
      if (!page) return;
      let first = -1,
        score = 0;
      if (phrase) {
        first = page.toLowerCase().indexOf(text);
        if (first < 0) return;
        score = 1;
      } else {
        const found = new Set<string>();
        for (const m of page.matchAll(/[\p{L}\p{N}]+/gu)) {
          const word = m[0].toLowerCase();
          if (tokens.has(word)) {
            if (first < 0) first = m.index;
            found.add(word);
          }
        }
        if (!found.size) return;
        score = found.size;
      }
      const start = Math.max(0, first - 120);
      results.push({ page: i + 1, matches: score, quote: page.slice(start, start + 480) });
    });
  results.sort((a, b) => b.matches - a.matches || a.page - b.page);
  return { hits: results.slice(offset, offset + 20), offset, count: results.length };
}
