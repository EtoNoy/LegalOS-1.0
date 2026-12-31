import { z } from "zod";

export const evidenceRows = z
  .array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      matter_id: z.uuid(),
      matter: z.string(),
      version: z.uuid(),
      version_number: z.int().positive(),
      page_number: z.int().positive().nullable(),
      ordinal: z.int().positive(),
      body: z.string().max(1200),
      is_ocr: z.boolean(),
    }),
  )
  .max(12);

const concepts = [
  [
    /\b(?:gf|girlfriend|bf|boyfriend|partner|spouse|husband|wife)\b/i,
    "girlfriend boyfriend partner relationship spouse",
    "Relationship",
  ],
  [
    /\b(?:hit|hits|hitting|slap(?:ped|ping)?|strike|striking|struck|punch(?:ed|ing)?|assault(?:ed)?)\b/i,
    "hit slapped struck punched assault",
    "Physical contact",
  ],
  [
    /\b(?:child|children|daughter|son|kids?|parenting)\b/i,
    "child daughter son children parenting",
    "Children",
  ],
  [
    /\b(?:hand[ -]?over|change[ -]?over|pick[ -]?up|drop[ -]?off|collect(?:ed|ing)?)\b/i,
    "handover changeover collected pickup",
    "Handover",
  ],
  [/\b(?:invoices?|bills?|billed|fees?|billing)\b/i, "invoice bill fees billing", "Billing"],
  [
    /\b(?:paid|pay(?:ment|ing)?s?|remittances?|receipts?|unpaid|settled)\b/i,
    "payment paid remittance receipt unpaid",
    "Payment",
  ],
  [
    /\b(?:lease|rental|tenant|landlord|tenancy|lessor|lessee|rent)\b/i,
    "lease tenancy landlord tenant rent",
    "Tenancy",
  ],
  [
    /\b(?:notice|notified|service of|served|notification)\b/i,
    "notice notified served notification",
    "Notice",
  ],
  [
    /\b(?:hearings?|court dates?|mentions?|listing|adjourn(?:ed|ment)?)\b/i,
    "hearing adjourned listing mention",
    "Court dates",
  ],
  [
    /\b(?:due date|deadlines?|time limit|expiry|expires?|expiration)\b/i,
    "deadline expiry due expires",
    "Deadline",
  ],
  [
    /\b(?:variations?|amend(?:ed|ments?)?|addend(?:um|a)|supersed(?:ed|es)|revised)\b/i,
    "variation amendment addendum superseded revised",
    "Amendments",
  ],
  [
    /\b(?:terminat(?:ed|ion|e)|cancel(?:led|lation)?|end(?:ing|ed)? the contract)\b/i,
    "termination terminated cancellation cancelled",
    "Termination",
  ],
] as const;

function normalized(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[–—‑]/g, "-").replace(/\s+/g, " ").trim();
}

function anchors(question: string) {
  const clean = normalized(question);
  const phrases = Array.from(clean.matchAll(/["“]([^"”]{3,100})["”]/g), (m) => m[1]!);
  const references = clean.match(/\b[a-z]{1,10}[-/]\d{2,}(?:[-/]\d+)*\b/g) ?? [];
  return { phrases: [...new Set(phrases)], references: [...new Set(references)] };
}

export function matchClues(question: string, body: string) {
  const text = normalized(body);
  const { phrases, references } = anchors(question);
  const labels: string[] = [];
  if (phrases.some((phrase) => text.includes(phrase))) labels.push("Quoted wording");
  const bodyRefs = new Set(anchors(body).references);
  if (references.some((ref) => bodyRefs.has(ref))) labels.push("Reference");
  for (const [pattern, , label] of concepts)
    if (pattern.test(question) && pattern.test(body)) labels.push(label);
  return labels;
}

export function evidenceTerms(question: string) {
  const matches = concepts.filter(([pattern]) => pattern.test(question));
  const clean = question.replace(/\bgf\b/gi, "girlfriend").replace(/\bbf\b/gi, "boyfriend");
  const terms = clean
    .replace(/\b(?:find|need|file|document|says|client|please|about|show|where|record)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    prompt: clean.slice(0, 500),
    terms: [terms || clean, ...matches.map(([, words]) => words)].join(" ").slice(0, 500),
  };
}

// Prioritise coverage of the remembered clues. Never infer a party's identity from pronouns.
export function rankEvidence<T extends { body: string }>(question: string, rows: T[]) {
  const wanted = directions(question);
  return rows
    .map((row) => {
      const seen = wanted.size === 1 ? directions(row.body) : new Set<string>();
      const bonus = seen.size === 1 ? (seen.has([...wanted][0] ?? "") ? 1 : -1) : 0;
      const clues = matchClues(question, row.body);
      const score = clues.reduce(
        (n, label) => n + (label === "Reference" || label === "Quoted wording" ? 15 : 3),
        bonus,
      );
      return { row, score };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ row }) => row);
}

// Text patterns describe wording only. Keep ambiguous and contrary evidence visible.
function directions(text: string) {
  const found = new Set<string>();
  const normal = text
    .toLowerCase()
    .replace(/\bgf\b/g, "girlfriend")
    .replace(/\bbf\b/g, "boyfriend")
    .replace(/\s+/g, " ");
  for (const [actor, target] of [
    ["girlfriend", "boyfriend"],
    ["boyfriend", "girlfriend"],
  ] as const) {
    const active = new RegExp(
      "\\b" +
        actor +
        " (?:allegedly |did not |never |denied |didn't )?(?:hit|hits|hitting|slap|slapping|slapped|strike|striking|struck|punch|punching|punched) (?:her |his |their |the |a )?" +
        target +
        "\\b",
    );
    const passive = new RegExp(
      "\\b" +
        target +
        " (?:was |is |being |had been )(?:not )?(?:hit|slapped|struck|punched) by (?:her |his |their |the |a )?" +
        actor +
        "\\b",
    );
    if (active.test(normal) || passive.test(normal)) found.add(actor);
  }
  return found;
}
// Probe both directions only when the question specifies an unambiguous role order.
// These are search strings, never assertions about the matter.
export function roleSearches(question: string) {
  const actors = directions(question);
  if (actors.size !== 1) return [];
  const actor = [...actors][0];
  const target = actor === "girlfriend" ? "boyfriend" : "girlfriend";
  const context = /\b(?:child|children|custody|handover)\b/i.test(question)
    ? " child handover"
    : "";
  return [
    target + " was struck by " + actor + context,
    actor + " was struck by " + target + context,
  ];
}

export function evidenceCue(question: string, body: string) {
  const wanted = directions(question);
  if (wanted.size !== 1) return "";
  const seen = directions(body);
  const cue =
    seen.size > 1
      ? "Both directions mentioned"
      : seen.size === 0
        ? ""
        : seen.has([...wanted][0] ?? "")
          ? "Same role order"
          : "Reversed roles";
  const denial =
    /\b(?:den(?:y|ies|ied|ial|ying)|never|not|no|false|disput(?:e|es|ed)|\w+n['’]t)\b/i.test(body);
  return [cue, denial ? "Possible denial or negation" : ""].filter(Boolean).join(" · ");
}

// The index call may take seconds. Reconcile its candidates against records
// still visible through the caller's RLS session immediately before returning.
export function currentEvidence<T extends { id: string; version: string; matter_id: string }>(
  hits: T[],
  visible: { id: string; current_version_id: string | null; matter_id: string | null }[],
) {
  const current = new Map(visible.map((row) => [row.id, row]));
  return hits.filter((hit) => {
    const row = current.get(hit.id);
    return row?.current_version_id === hit.version && row.matter_id === hit.matter_id;
  });
}
