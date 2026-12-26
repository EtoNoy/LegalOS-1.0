import { z } from "zod";

const verdict = z.enum(["approved", "rejected", "corrected"]);
const scope = { firmId: z.uuid(), matterId: z.uuid() };
export const graphQuery = z.strictObject({
  ...scope,
  history: z.boolean(),
  offset: z.int().nonnegative(),
  filter: z.string().trim().max(240),
});
export const decisionInput = z
  .strictObject({
    ...scope,
    edge: z.uuid(),
    expected: z.int().nonnegative(),
    verdict,
    correction: z.string().trim().min(1).max(240).nullable(),
  })
  .refine((d) => (d.verdict === "corrected") === (d.correction !== null));
export const graphPage = z.object({
  canReview: z.boolean(),
  edges: z
    .array(
      z.object({
        id: z.uuid(),
        version_id: z.uuid(),
        name: z.string(),
        version_number: z.int(),
        ordinal: z.int(),
        page: z.int().nullable(),
        live: z.boolean(),
        captured: z.string(),
        retired: z.string().nullable(),
        claim: z.object({
          subject: z.string().nullable(),
          predicate: z.string(),
          object: z.string(),
          quote: z.string(),
        }),
        decisions: z
          .array(
            z.object({
              revision: z.int().positive(),
              reviewer: z.uuid(),
              decided: z.string(),
              verdict,
              correction: z.string().nullable(),
            }),
          )
          .max(50),
      }),
    )
    .max(26),
});
export type GraphPage = z.infer<typeof graphPage>;
export type Decision = z.infer<typeof decisionInput>;
