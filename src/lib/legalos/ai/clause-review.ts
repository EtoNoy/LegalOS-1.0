import type { RetrievedMatterPassage } from "./contracts";

const topics: [string, RegExp, string][] = [
  [
    "Indemnity",
    /\b(?:indemnif(?:y|ies|ied|ication)|indemnit(?:y|ies)|hold harmless)\b/i,
    "Who bears loss? Check third-party claims, defence control and whether the liability cap applies.",
  ],
  [
    "Liability",
    /\b(?:liability (?:cap|shall|is|will|must|for|under)|(?:limit(?:ation)? of|aggregate|unlimited|maximum) liability|consequential loss)\b/i,
    "Check the cap, its calculation period, exclusions and any uncapped liabilities.",
  ],
  [
    "Termination",
    /\b(?:terminat(?:e|ion|es|ed)|right to cancel)\b/i,
    "Check who may terminate, notice, remedy periods, exit costs and surviving obligations.",
  ],
  [
    "Renewal",
    /\b(?:renew(?:s|al|ed)? automatically|automatic(?:ally)? renew(?:al|s|ed)?|renewal term)\b/i,
    "Check the renewal period and the last date and permitted method for opting out.",
  ],
  [
    "Payment",
    /\b(?:payment (?:terms|is due|must|shall)|must pay|shall pay|late payment|default interest)\b/i,
    "Check the payment trigger, disputed invoices, interest and tax treatment.",
  ],
  [
    "Confidentiality",
    /\b(?:confidential information|obligations? of confidentiality|non-disclosure)\b/i,
    "Check permitted disclosures, exceptions, return of material and duration.",
  ],
  [
    "Governing law",
    /\b(?:governed by|governing law|exclusive jurisdiction)\b/i,
    "Check the chosen law, forum and dispute procedure against the parties and place of performance.",
  ],
  [
    "Assignment",
    /\b(?:may (?:not )?assign|must not assign|assignment of (?:this|the) agreement)\b/i,
    "Check consent requirements, exceptions and change of control.",
  ],
  [
    "Intellectual property",
    /\b(?:intellectual property rights|assigns? (?:all )?copyright|perpetual licence)\b/i,
    "Distinguish existing rights from new work and check licence scope, duration and sublicensing.",
  ],
];
export type ClauseHit = {
  sourceId: string;
  quote: string;
  topics: { title: string; check: string }[];
};
export function clauseReview(passages: RetrievedMatterPassage[]) {
  const hits: ClauseHit[] = [];
  const seen = new Set<string>();
  for (const { source, content } of passages) {
    if (source.ocr || !source.documentVersionId) continue;
    for (const line of content.split(/[\r\n]+/)) {
      const quote = line.trim();
      if (quote.length < 12) continue;
      const tags = topics
        .filter(([, rule]) => rule.test(quote))
        .map(([title, , check]) => ({ title, check }));
      if (!tags.length) continue;
      const key = JSON.stringify([source.documentVersionId, quote]);
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ sourceId: source.sourceId, quote, topics: tags });
    }
  }
  // Interleave documents so one long agreement does not crowd out its counterparts.
  const buckets = new Map<string, ClauseHit[]>();
  const ids = new Map(passages.map((p) => [p.source.sourceId, p.source.documentId]));
  for (const hit of hits) {
    const key = ids.get(hit.sourceId)!;
    const bucket = buckets.get(key) ?? [];
    bucket.push(hit);
    buckets.set(key, bucket);
  }
  const clauses: ClauseHit[] = [];
  for (let i = 0; clauses.length < Math.min(60, hits.length); i++) {
    for (const bucket of buckets.values())
      if (bucket[i] && clauses.length < 60) clauses.push(bucket[i]!);
  }
  return { clauses, clauseCount: hits.length };
}
