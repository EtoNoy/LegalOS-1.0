import type { RetrievedMatterPassage as Passage } from "./contracts";

// Physical PDF numbers only. Never expand an arbitrary range into unbounded calls.
export function pageFocus(question: string) {
  const pages = new Set<number>();
  const normalized = question.replace(/(\d),(?=\d{3}\b)/g, "$1");
  for (const match of normalized.matchAll(
    /\b(?:pages?|pp?\.)\s*#?\s*(\d+(?:(?:\s*,\s*(?:and\s+)?|\s+(?:and|to|through|vs\.?|versus)\s+|\s*[-–]\s*)\d+)*)/gi,
  )) {
    const terms = match[1]!.split(/(\D+)/);
    let previous = 0;
    for (let i = 0; i < terms.length; i += 2) {
      const n = Number(terms[i]);
      if (n < 1 || n > 8000) return { pages: [...pages], overflow: true };
      const range = i > 0 && /to|through|[-–]/i.test(terms[i - 1]!);
      if (range && n < previous) return { pages: [...pages], overflow: true };
      for (let p = range ? previous + 1 : n; p <= n; p++) {
        if (pages.size === 4 && !pages.has(p)) return { pages: [...pages], overflow: true };
        pages.add(p);
      }
      previous = n;
    }
  }
  return { pages: [...pages], overflow: false };
}

export async function caseSearch(
  question: string,
  retrieval: string,
  previous: string[],
  lookup: (term: string) => Promise<Passage[]>,
) {
  const current = pageFocus(question);
  const focus =
    !current.pages.length &&
    !current.overflow &&
    /\b(those pages|these pages|that page|the same pages?)\b/i.test(question)
      ? pageFocus(previous.at(-1) ?? "")
      : current;
  const targeted = focus.pages.length > 0 || focus.overflow;
  const anchors = Array.from(
    question.matchAll(/["“]([^"”]{3,90})["”]|\b([a-z]{1,10}[-/]?\d{2,}(?:[-/]\d+)*)\b/gi),
    (m) => m[1] ?? m[2]!,
  );
  const clauses = question
    .split(/\s+(?:versus|vs\.?|and|compared (?:to|with)|but)\s+|[?;]+/i)
    .map((x) => x.trim())
    .filter((x) => x.length >= 4);
  // A general request for a case briefing needs more than an embedding of "summarise".
  const briefing =
    /\b(?:summari[sz]e|summary|briefing|overview|assess)\b/i.test(question) &&
    /\b(?:case|file|matter|evidence|bundle)\b/i.test(question);
  const terms = targeted
    ? focus.pages.map((p) => "page " + p)
    : [
        ...new Set([
          retrieval,
          ...anchors,
          ...(clauses.length > 1 ? clauses : []),
          ...(previous.length ? [question] : []),
          ...(briefing
            ? [
                "key events dates chronology notice hearing",
                "witness accounts disputed facts contradictory evidence",
                "orders obligations deadlines outstanding issues",
              ]
            : []),
        ]),
      ].slice(0, 4);
  const groups = await Promise.all(
    terms.map(async (term, i) => {
      const hits = await lookup(term);
      return targeted ? hits.filter((h) => h.source.pageStart === focus.pages[i]) : hits;
    }),
  );
  const missing = focus.pages.filter((_, i) => !groups[i]?.length);
  const selected = new Map<string, Passage>();
  const revisions = new Map<string, string>();
  // Interleave independent searches so a frequent term cannot crowd out the second account.
  for (let rank = 0; rank < 8; rank++)
    for (const hits of groups) {
      const hit = hits[rank];
      if (!hit) continue;
      const { documentId, documentVersionId, chunkId } = hit.source;
      const revision = JSON.stringify([
        documentVersionId,
        chunkId.includes("/") ? chunkId.split("/")[0] : null,
      ]);
      if (revisions.has(documentId) && revisions.get(documentId) !== revision)
        throw Error("Evidence changed");
      revisions.set(documentId, revision);
      const key = JSON.stringify([documentId, chunkId]);
      if (selected.size < 12 && !selected.has(key))
        selected.set(key, {
          ...hit,
          source: { ...hit.source, sourceId: "S" + (selected.size + 1) },
        });
    }
  return {
    passages: [...selected.values()],
    focus: focus.pages,
    overflow: focus.overflow,
    missing,
    passes: terms.length,
    targeted,
  };
}
