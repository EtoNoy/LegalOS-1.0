import { familyContext, roleSearches } from "./firm-evidence";
import type { RetrievedMatterPassage as Passage } from "./contracts";

// Physical PDF numbers only. Never expand an arbitrary range into unbounded calls.
export function pageFocus(question: string) {
  const pages = new Set<number>();
  const normalized = question.replace(/(\d),(?=\d{3}\b)/g, "$1");
  for (const match of normalized.matchAll(
    /\b(?:pages?|pp?\.)\s*#?\s*(\d+(?:(?:\s*,\s*(?:and\s+)?|\s+(?:and|to|through|vs\.?|versus)\s+|\s*[-–—]\s*)\d+)*)/gi,
  )) {
    const terms = match[1]!.split(/(\D+)/);
    let previous = 0;
    for (let i = 0; i < terms.length; i += 2) {
      const n = Number(terms[i]);
      if (n < 1 || n > 8000) return { pages: [...pages], overflow: true };
      const range = i > 0 && /to|through|[-–—]/i.test(terms[i - 1]!);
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

// Resolve only explicit references in the recent user questions. An unrelated
// turn breaks the chain. Never use generated answers as a source of page IDs.
export function resolvePageFocus(question: string, previous: string[]) {
  let prior: number[] = [];
  let unresolved = false;
  const current = pageFocus(question);
  if (current.overflow) return { ...current, unresolved: false };
  for (const turn of [...previous.slice(-3), question]) {
    const explicit = pageFocus(turn);
    const same = /\b(those pages|these pages|that page|the same pages?)\b/i.exec(turn);
    const moves = [
      ...turn.matchAll(
        /\b(next|previous|preceding|following)\s+(?:(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+)?(pages?)\b/gi,
      ),
    ];
    // “The following pages 2 and 3” provides its own numbers.
    if (explicit.pages.length && /\bfollowing pages?\s*#?\s*\d/i.test(turn) && moves.length === 1)
      moves.length = 0;
    unresolved = !!same || !!moves.length;
    if (explicit.overflow) {
      prior = [];
      continue;
    }
    if (!same && !moves.length) {
      prior = explicit.pages;
      continue;
    }
    const move = moves[0];
    if (
      !prior.length ||
      moves.length > 1 ||
      (same && /page$/i.test(same[0]) && prior.length !== 1) ||
      (move && explicit.pages.length)
    ) {
      prior = [];
      continue;
    }
    const pages = new Set(same ? prior : []);
    for (const page of explicit.pages) pages.add(page);
    if (move) {
      const count = move[2]?.toLowerCase();
      const words = ["", "one", "two", "three", "four"];
      const size = count
        ? words.includes(count)
          ? words.indexOf(count)
          : Number(count)
        : move[3]?.toLowerCase() === "page"
          ? 1
          : 0;
      if (!Number.isInteger(size) || size < 1 || size > 4) {
        prior = [];
        continue;
      }
      const start = /next|following/i.test(move[1]!)
        ? Math.max(...prior) + 1
        : Math.min(...prior) - size;
      for (let i = 0; i < size; i++) pages.add(start + i);
    }
    prior = pages.size <= 4 && [...pages].every((n) => n >= 1 && n <= 8000) ? [...pages] : [];
  }
  return { pages: prior, overflow: false, unresolved: unresolved && !prior.length };
}

// Search both sides of a disputed issue. These probes never become model instructions.
function issueProbes(question: string, anchors: string[]) {
  const issues: [RegExp, string, string][] = [
    [
      /\b(?:hit|hitting|struck|assault(?:ed|ing)?|push(?:ed|ing)|slapped|punched)\b/i,
      "witness statement physical assault struck incident",
      "denied assault conflicting account self defence retraction",
    ],
    [
      /\b(?:invoices?|paid|payment|refund|unpaid)\b/i,
      "invoice payment receipt bank transfer settlement",
      "disputed amount corrected invoice credit note reversal outstanding balance",
    ],
    [
      /\b(?:attend(?:ed|ance)?|present|interview|arrived)\b/i,
      "attendance register arrival time interview record",
      "absence nonattendance rescheduled corrected time cancellation",
    ],
    [
      /\b(?:agreement|contract|clause|notice|termination|obligation)\b/i,
      "original signed agreement obligation notice service",
      "amendment exception waiver superseded clause disputed service",
    ],
  ];
  const context = [...anchors.slice(0, 2)];
  const detail = familyContext(question);
  if (detail) context.push(detail);
  const matches = issues.filter(([pattern]) => pattern.test(question));
  return [2, 1].flatMap((i) => matches.map((issue) => [...context, issue[i]].join(" ")));
}

export async function caseSearch(
  question: string,
  retrieval: string,
  previous: string[],
  lookup: (term: string) => Promise<Passage[]>,
) {
  const focus = resolvePageFocus(question, previous);
  const targeted = focus.pages.length > 0 || focus.overflow || focus.unresolved;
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
  const probes = briefing || targeted ? [] : issueProbes(question, anchors);
  const terms = targeted
    ? focus.pages.map((p) => "page " + p)
    : [
        ...new Set([
          retrieval,
          ...anchors,
          ...roleSearches(question),
          ...probes.slice(0, 1),
          ...(clauses.length > 1 ? clauses : []),
          ...probes.slice(1),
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
  const pool = new Map<string, Passage>();
  const leaders = new Set<string>();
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
      const prior = pool.get(key);
      if (
        prior &&
        (prior.content !== hit.content ||
          prior.source.pageStart !== hit.source.pageStart ||
          prior.matterId !== hit.matterId ||
          prior.firmId !== hit.firmId)
      )
        throw Error("Evidence changed");
      if (!prior) pool.set(key, hit);
      if (rank === 0) leaders.add(key);
    }
  // Preserve each query's strongest match. Allocate remaining slots to new
  // documents, then unseen physical pages, then remaining chunks in rank order.
  const selected = new Map<string, Passage>();
  const docs = new Set<string>();
  const pages = new Set<string>();
  const contexts = new Map<string, Set<string>>();
  for (const [i, hits] of groups.entries()) {
    for (const h of hits) {
      const key = JSON.stringify([h.source.documentId, h.source.chunkId]);
      const passes = contexts.get(key) ?? new Set<string>();
      passes.add(terms[i]!);
      contexts.set(key, passes);
    }
  }
  for (const stage of ["leader", "document", "page", "remaining"]) {
    for (const [key, hit] of pool) {
      if (selected.size >= 12 || selected.has(key)) continue;
      const { documentId, pageStart } = hit.source;
      const page = JSON.stringify([documentId, pageStart]);
      if (stage === "leader" && !leaders.has(key)) continue;
      if (stage === "document" && docs.has(documentId)) continue;
      if (stage === "page" && (pageStart === null || pages.has(page))) continue;
      docs.add(documentId);
      if (pageStart !== null) pages.add(page);
      selected.set(key, { ...hit, source: { ...hit.source, sourceId: "S" + (selected.size + 1) } });
    }
  }
  const breakdown = terms.map((term) => ({
    term,
    refs: [...selected]
      .filter(([key]) => contexts.get(key)?.has(term))
      .map(([, hit]) => hit.source.sourceId),
  }));
  return {
    breakdown,
    candidates: pool.size,
    documents: docs.size,
    physicalPages: pages.size,
    passages: [...selected.values()],
    focus: focus.pages,
    unresolved: focus.unresolved,
    overflow: focus.overflow,
    missing,
    passes: terms.length,
    targeted,
  };
}
