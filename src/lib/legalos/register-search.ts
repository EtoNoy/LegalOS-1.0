import { z } from "zod";
export const registerTerm = z
  .string()
  .trim()
  .max(100)
  .refine((value) => !/[\p{Cc}]/u.test(value))
  .default("");
// PostgreSQL's literal director prevents regex syntax in search terms.
// Quote the operand separately for the PostgREST logical filter grammar.
export function evidenceFilter(value: string) {
  const literal = JSON.stringify("***=" + value);
  return ["title", "exhibit_reference", "source_name", "source_reference", "description"]
    .map((column) => column + ".imatch." + literal)
    .join(",");
}
