import { z } from "zod";
import type { GraphPage } from "./ai/graph";

const referenceList = z.array(
  z.strictObject({
    id: z.uuid(),
    version: z.uuid(),
    revision: z.int().positive(),
    offset: z.int().min(0).max(100000).multipleOf(25),
  }),
);
export const linkedRefs = referenceList
  .max(25)
  .refine(
    (v) => new Set(v.map((r) => r.id + "." + r.revision + "." + r.version)).size === v.length,
  );
export const refs = referenceList
  .max(5)
  .refine((v) => new Set(v.map((r) => r.id)).size === v.length);
type Ref = z.infer<typeof refs>[number];
type Edge = GraphPage["edges"][number];
export function reviewed(edge: Edge, offset: number) {
  const last = edge.decisions[0];
  if (
    !edge.live ||
    edge.retired !== null ||
    !last ||
    !["approved", "corrected"].includes(last.verdict)
  )
    return null;
  const value = last.verdict === "corrected" ? last.correction : edge.claim.object;
  if (!value?.trim()) return null;
  const fact = [edge.claim.subject, edge.claim.predicate, value].filter(Boolean).join(" · ");
  return {
    ref: { id: edge.id, version: edge.version_id, revision: last.revision, offset },
    fact,
    label:
      edge.name +
      " · v" +
      edge.version_number +
      " · " +
      (edge.page ? "Page " + edge.page : "Excerpt " + edge.ordinal),
  };
}
export type Picked = NonNullable<ReturnType<typeof reviewed>>;
export async function resolveFacts(selected: Ref[], load: (offset: number) => Promise<GraphPage>) {
  const pages = new Map<number, GraphPage>();
  for (const { offset } of selected) if (!pages.has(offset)) pages.set(offset, await load(offset));
  return selected.map(({ id, offset, revision, version }) => {
    const edge = pages
      .get(offset)
      ?.edges.slice(0, 25)
      .find((e) => e.id === id);
    const pick = edge && reviewed(edge, offset);
    if (!pick || pick.ref.version !== version || pick.ref.revision !== revision)
      throw Error("Evidence changed");
    return pick.fact;
  });
}
