import { evidenceCue } from "./firm-evidence";
export type BundleHit = {
  cue?: string;
  terms?: string[];
  page: number;
  quote: string;
  matches: number;
};
export type BundleRequest =
  | { analyse: true }
  | { file: File }
  | { query: string; phrase: boolean; related?: boolean; offset: number }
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
export function findBundle(
  pages: string[],
  query: string,
  phrase: boolean,
  offset: number,
  related = false,
) {
  if (related && !phrase) return relatedSearch(pages, query, offset);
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

// Deliberately small vocabulary. Never expand names, numbers or file references.
const relatedWords = new Map<string, string>();
for (const group of [
  "girlfriend gf",
  "boyfriend bf",
  "child children daughter son kid kids",
  "hit hitting hits slap slapped slapping punch punched punching strike struck striking assault assaulted",
  "handover changeover pickup dropoff",
  "car vehicle automobile",
  "hearing hearings listing listings",
  "adjourn adjourned adjournment postponed rescheduled",
  "invoice invoices bill billed",
  "paid payment payments remittance",
  "agreement contract",
  "amendment amendments variation variations addendum",
  "interview interviewed interviews",
  "email emails emailed",
  "phone telephone call called",
]) {
  const synonyms = group.split(" ");
  for (const word of synonyms) relatedWords.set(word, synonyms[0]!);
}
const filler = new Set(
  "a an i need find me file says client my her his their our your it is of on at to in or by can you show looking about there".split(
    " ",
  ),
);
const concept = (word: string) => relatedWords.get(word) ?? word;
function relatedSearch(pages: string[], query: string, offset: number) {
  const wanted = new Set(
    words(query)
      .filter((t) => !stop.has(t) && !filler.has(t))
      .map(concept),
  );
  const results: (BundleHit & { direction: number; span: number })[] = [];
  if (wanted.size)
    pages.forEach((page, index) => {
      // Track just the latest hit per concept. Map insertion order puts the
      // oldest active term first, even on long pages with repetitive headers.
      const window = new Map<string, { word: string; start: number }>();
      let count = 0,
        span = Infinity,
        start = 0;
      for (const m of page.matchAll(/[\p{L}\p{N}]+/gu)) {
        const word = m[0].toLowerCase(),
          key = concept(word);
        if (!wanted.has(key)) continue;
        window.delete(key);
        window.set(key, { word, start: m.index });
        const end = m.index + word.length;
        let oldest = window.entries().next().value;
        while (oldest && end - oldest[1].start > 360) {
          window.delete(oldest[0]);
          oldest = window.entries().next().value;
        }
        if (!oldest) continue;
        const width = end - oldest[1].start;
        if (window.size > count || (window.size === count && width < span)) {
          count = window.size;
          span = width;
          start = oldest[1].start;
        }
      }
      if (!count) return;
      const left = Math.max(0, start - 60);
      const quote = page.slice(left, left + 480);
      const cue = evidenceCue(query, quote);
      const terms = [
        ...new Set(words(page.slice(start, start + span)).filter((t) => wanted.has(concept(t)))),
      ];
      results.push({
        page: index + 1,
        quote,
        matches: count,
        terms,
        cue,
        span,
        direction: cue.startsWith("Same role order")
          ? 1
          : cue.startsWith("Reversed roles")
            ? -1
            : 0,
      });
    });
  results.sort(
    (a, b) =>
      b.matches - a.matches || b.direction - a.direction || a.span - b.span || a.page - b.page,
  );
  return { hits: results.slice(offset, offset + 20), offset, count: results.length };
}
