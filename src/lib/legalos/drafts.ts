import { z } from "zod";
const inline = z.union([
  z.strictObject({
    type: z.literal("text"),
    text: z.string().min(1),
    marks: z
      .array(z.strictObject({ type: z.enum(["bold", "italic", "underline", "strike"]) }))
      .max(4)
      .optional(),
  }),
  z.strictObject({ type: z.literal("hardBreak") }),
]);
const line = z.array(inline).optional();
export const draftBody = z
  .strictObject({
    type: z.literal("doc"),
    content: z
      .array(
        z.union([
          z.strictObject({ type: z.literal("paragraph"), content: line }),
          z.strictObject({
            type: z.literal("heading"),
            attrs: z.strictObject({ level: z.union([z.literal(1), z.literal(2)]) }),
            content: line,
          }),
        ]),
      )
      .min(1)
      .max(3000),
  })
  .refine((b) => new TextEncoder().encode(JSON.stringify(b)).length <= 240000);
const scope = { firmId: z.uuid(), matterId: z.uuid() };
export const readInput = z.strictObject({
  ...scope,
  draft: z.uuid().optional(),
  revision: z.int().positive().optional(),
});
export const saveInput = z.strictObject({
  ...scope,
  draft: z.uuid(),
  expected: z.int().nonnegative(),
  title: z.string().trim().min(1).max(160),
  body: draftBody,
});
export const draftHead = z.object({
  draft: z.uuid(),
  title: z.string(),
  revision: z.int().positive(),
  saved: z.string(),
});
export const draftRecord = draftHead.extend({ body: draftBody, author: z.uuid() });
export const assistInput = z
  .strictObject({
    ...scope,
    destination: z.string().max(150),
    instruction: z.string().trim().min(1).max(1800),
    selection: z.string().max(5000),
    before: z.string().max(1200),
    after: z.string().max(1200),
  })
  .refine((v) => v.selection.trim().length > 0 || (!v.selection && !v.before && !v.after));
export type Assist = z.infer<typeof assistInput>;
export type Head = z.infer<typeof draftHead>;
export type DraftBody = z.infer<typeof draftBody>;
