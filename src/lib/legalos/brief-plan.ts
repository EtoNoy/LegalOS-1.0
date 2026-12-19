import { z } from "zod";
import { type Entry, type Source, checkSelection } from "./brief";

type Scope = { firmId: string; clientId: string; matterId: string };
const schema = z.strictObject({
  format: z.literal("legalos-brief-1"),
  firmId: z.uuid(),
  clientId: z.uuid(),
  matterId: z.uuid(),
  notes: z.string().max(1800),
  entries: z
    .array(
      z.strictObject({
        id: z.uuid(),
        versionId: z.uuid(),
        version: z.number().int().positive(),
        hash: z.string().regex(/^[a-f0-9]{64}$/),
        size: z.number().int().positive(),
        name: z.string().max(1000),
        label: z.string().max(1000),
        pages: z.string().max(250),
      }),
    )
    .min(1)
    .max(20),
});
export function parsePlan(text: string, scope: Scope) {
  const plan = schema.parse(JSON.parse(text));
  if (
    plan.firmId !== scope.firmId ||
    plan.clientId !== scope.clientId ||
    plan.matterId !== scope.matterId
  )
    throw Error("Wrong matter");
  checkSelection(plan.entries, plan.entries);
  return plan;
}
export function savePlan(scope: Scope, entries: Entry[], notes: string) {
  const text = JSON.stringify({ format: "legalos-brief-1", ...scope, notes, entries }, null, 2);
  parsePlan(text, scope);
  const blob = new Blob([text], { type: "application/json" });
  if (blob.size > 262144) throw Error("Plan too large");
  return blob;
}
export function comparePlan(entries: Entry[], current: Source[]) {
  const changes: string[] = [];
  const revised = entries.map((e, i) => {
    const source = current.find((c) => c.id === e.id);
    if (!source) throw Error("Missing source");
    if (
      source.versionId !== e.versionId ||
      source.name !== e.name ||
      source.version !== e.version ||
      source.hash !== e.hash ||
      source.size !== e.size
    ) {
      changes.push(
        "Exhibit " + (i + 1) + " · v" + e.version + " → v" + source.version + " · " + source.name,
      );
    }
    return { ...source, label: e.label, pages: e.pages };
  });
  checkSelection(revised, current);
  return { changes, revised };
}
