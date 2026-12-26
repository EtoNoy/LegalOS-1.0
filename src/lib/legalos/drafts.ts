import { refs, linkedRefs } from "./draft-evidence";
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
const layout = z.strictObject({
  header: z.string().max(60),
  footer: z.string().max(60),
  numbers: z.boolean(),
  margin: z.union([z.literal(48), z.literal(72), z.literal(96)]),
});
export type PageSettings = z.infer<typeof layout>;
const cell = z.strictObject({
  type: z.enum(["tableCell", "tableHeader"]),
  attrs: z
    .strictObject({
      colspan: z.literal(1),
      rowspan: z.literal(1),
      colwidth: z.null().optional(),
      align: z.enum(["left", "right", "center", "justify"]).nullish(),
    })
    .optional(),
  content: z.array(z.union([paragraph, heading, list(8)])).min(1),
});
const table = z
  .strictObject({
    type: z.literal("table"),
    content: z
      .array(z.strictObject({ type: z.literal("tableRow"), content: z.array(cell).min(1).max(32) }))
      .min(1),
  })
  .refine((t) => t.content.every((row) => row.content.length === t.content[0]?.content.length));
const image = z.strictObject({
  type: z.literal("image"),
  attrs: z.strictObject({
    src: z
      .string()
      .max(200000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/),
    alt: z.string().max(100),
    title: z.null(),
    width: z.int().min(1).max(480),
    height: z.int().min(1).max(560),
  }),
});
export const draftBody = z
  .strictObject({
    type: z.literal("doc"),
    attrs: z.strictObject({ layout: layout.nullish(), sources: linkedRefs.nullish() }).optional(),
    content: z
      .array(
        z.union([
          paragraph,
          heading,
          list(8),
          table,
          image,
          z.strictObject({ type: z.literal("pageBreak") }),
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
    evidence: refs.optional(),
    review: z.literal(true).optional(),
    instruction: z.string().trim().min(1).max(1800),
    selection: z.string().max(5000),
    before: z.string().max(1200),
    after: z.string().max(1200),
  })
  .refine((v) => !v.review || (!v.before && !v.after && !!v.selection.trim()))
  .refine((v) => v.selection.trim().length > 0 || (!v.selection && !v.before && !v.after));
export type Assist = z.infer<typeof assistInput>;
export type Head = z.infer<typeof draftHead>;
export type DraftBody = z.infer<typeof draftBody>;

export const reviewFindings = z.strictObject({
  findings: z
    .array(
      z.strictObject({
        kind: z.enum(["Conflict", "Missing support", "Ambiguity", "Action"]),
        quote: z.string().trim().min(4).max(350),
        concern: z.string().trim().min(1).max(600),
        check: z.string().trim().min(1).max(400),
      }),
    )
    .max(8),
});
export function validateReview(raw: unknown, selection: string) {
  const result = reviewFindings.parse(raw);
  if (
    /[\u202a-\u202e\u2066-\u2069]/u.test(JSON.stringify(result)) ||
    result.findings.some((f) => !selection.includes(f.quote))
  )
    throw Error("Unverified draft excerpt");
  return result.findings;
}
