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
  [/\b(?:gf|girlfriend|bf|boyfriend|partner)\b/i, "girlfriend boyfriend partner relationship"],
  [/\b(?:hit|hits|hitting|slapped|struck|punched)\b/i, "hit slapped struck punched assault"],
  [/\b(?:child|children|daughter|son|kids?)\b/i, "child daughter son children parenting handover"],
] as const;

export function evidenceTerms(question: string) {
  const matches = concepts.filter(([pattern]) => pattern.test(question));
  const clean = question.replace(/\bgf\b/gi, "girlfriend").replace(/\bbf\b/gi, "boyfriend");
  const terms = clean
    .replace(/\b(?:find|need|file|document|says|client|please|about|show|where|record)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    prompt: clean.slice(0, 500),
    terms: [...matches.map(([, words]) => words), terms || clean].join(" ").slice(0, 500),
  };
}

// Prioritise coverage of the remembered clues. Never infer a party's identity from pronouns.
export function rankEvidence<T extends { body: string }>(question: string, rows: T[]) {
  const requested = concepts
    .filter(([pattern]) => pattern.test(question))
    .map(([, words]) => new RegExp("\\b(" + words.split(" ").join("|") + ")\\b", "i"));
  const wanted = directions(question);
  return rows
    .map((row) => {
      const seen = wanted.size === 1 ? directions(row.body) : new Set<string>();
      const bonus = seen.size === 1 ? (seen.has([...wanted][0] ?? "") ? 1 : -1) : 0;
      return { row, score: requested.filter((re) => re.test(row.body)).length * 3 + bonus };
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
