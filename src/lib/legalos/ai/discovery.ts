import { z } from "zod";
export const discovered = z
  .array(
    z.object({
      kind: z.string(),
      record: z.uuid(),
      target: z.uuid(),
      title: z.string(),
      matter: z.string().nullable(),
      tab: z.enum([
        "draft",
        "client",
        "enquiry",
        "task",
        "communication",
        "document",
        "overview",
        "billing",
        "preparation",
        "dates",
        "time",
        "people",
      ]),
    }),
  )
  .max(30);
export type Hit = z.infer<typeof discovered>[number];

export function discoveryRequest(row: Hit) {
  const { target: id, title, tab } = row;
  switch (tab) {
    case "draft":
      return { id, title, kind: "Draft", destination: "drafting" } as const;
    case "enquiry":
      return { id, title, kind: "Enquiry", destination: "clients" } as const;
    case "client":
      return { id, title, kind: "Client", destination: "clients" } as const;
    case "task":
      return { id, title, kind: "Task", destination: "tasks" } as const;
    case "communication":
      return { id, title, kind: "Activity", destination: "communications" } as const;
    case "document":
      return { id, title, kind: "Document", destination: "documents" } as const;
    default:
      return { id, title, tab, kind: "Matter", destination: "matters" } as const;
  }
}

// Use the same informal incident vocabulary as document search. Keep identifiers intact.
export function discoveryTerms(question: string) {
  const clean = question
    .replace(
      /\b(?:show|please|find|where|need|look|search|tell|says|about|related|records?|files?)\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  const extras = [
    [/\b(?:hearing|appointment|listing)\b/i, "calendar event court"],
    [/\b(?:bills?|billing)\b/i, "invoice payment"],
    [/\b(?:calls?|emails?|messages?)\b/i, "communication"],
    [/\b(?:gf|girlfriend)\b/i, "girlfriend partner"],
    [/\b(?:bf|boyfriend)\b/i, "boyfriend partner"],
    [/\b(?:hit|hitting|struck|slap)\b/i, "hit struck slapped assault"],
    [/\b(?:kids?|children|child)\b/i, "daughter son child"],
  ] as const;
  return [clean || question, ...extras.filter(([re]) => re.test(question)).map(([, v]) => v)]
    .join(" ")
    .slice(0, 500);
}
