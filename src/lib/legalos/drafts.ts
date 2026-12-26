import { refs } from "./draft-evidence";
import { z } from "zod";
export const fonts = [
  "Times New Roman",
  "Georgia",
  "Arial",
  "Calibri",
  "Cambria",
  "Verdana",
] as const;
export const sizes = [
  "9pt",
  "10pt",
  "11pt",
  "12pt",
  "14pt",
  "16pt",
  "18pt",
  "20pt",
  "24pt",
  "28pt",
  "32pt",
] as const;
const style = z.strictObject({
  type: z.literal("textStyle"),
  attrs: z.strictObject({
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullish(),
    fontFamily: z.enum(fonts).nullish(),
    fontSize: z.enum(sizes).nullish(),
  }),
});
const inline = z.union([
  z.strictObject({
    type: z.literal("text"),
    text: z.string().min(1),
    marks: z
      .array(
        z.union([
          z.strictObject({
            type: z.enum([
              "bold",
              "italic",
              "underline",
              "strike",
              "highlight",
              "superscript",
              "subscript",
            ]),
          }),
          style,
        ]),
      )
      .max(8)
      .optional(),
  }),
  z.strictObject({ type: z.literal("hardBreak") }),
]);
const line = z.array(inline).optional();
const align = {
  spacing: z.union([z.literal(1), z.literal(1.15), z.literal(1.5), z.literal(2)]).nullish(),
  inset: z.int().min(0).max(3).nullish(),
  textAlign: z.enum(["left", "center", "right", "justify"]).nullish(),
};
const paragraph = z.strictObject({
  type: z.literal("paragraph"),
  attrs: z.strictObject(align).optional(),
  content: line,
});
const heading = z.strictObject({
  type: z.literal("heading"),
  attrs: z.strictObject({ ...align, level: z.union([z.literal(1), z.literal(2)]) }),
  content: line,
});
type List = {
  type: "bulletList" | "orderedList";
  attrs?: { start: number; type?: string | null | undefined } | undefined;
  content: { type: "listItem"; content: (z.infer<typeof paragraph> | List)[] }[];
};
function list(depth: number): z.ZodType<List> {
  const child = depth > 0 ? z.union([paragraph, z.lazy(() => list(depth - 1))]) : paragraph;
  const items = z
    .array(
      z.strictObject({
        type: z.literal("listItem"),
        content: z
          .array(child)
          .min(1)
          .refine((v) => v[0]?.type === "paragraph"),
      }),
    )
    .min(1);
  return z.union([
    z.strictObject({
      type: z.literal("orderedList"),
      attrs: z
        .strictObject({
          start: z.int().min(0).max(999999),
          type: z.enum(["1", "a", "A", "i", "I"]).nullish(),
        })
        .optional(),
      content: items,
    }),
    z.strictObject({ type: z.literal("bulletList"), content: items }),
  ]);
}
export const draftBody = z
  .strictObject({
    type: z.literal("doc"),
    content: z
      .array(z.union([paragraph, heading, list(8)]))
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
    evidence: refs.optional(),
    instruction: z.string().trim().min(1).max(1800),
    selection: z.string().max(5000),
    before: z.string().max(1200),
    after: z.string().max(1200),
  })
  .refine((v) => v.selection.trim().length > 0 || (!v.selection && !v.before && !v.after));
export type Assist = z.infer<typeof assistInput>;
export type Head = z.infer<typeof draftHead>;
export type DraftBody = z.infer<typeof draftBody>;
