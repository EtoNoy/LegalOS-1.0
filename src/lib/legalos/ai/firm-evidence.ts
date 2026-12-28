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
  const score = (row: T) => requested.filter((re) => re.test(row.body)).length;
  return rows.slice().sort((a, b) => score(b) - score(a));
}
