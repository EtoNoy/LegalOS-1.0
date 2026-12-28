import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { openingSchema, type RetrievedMatterPassage } from "./contracts";

const rows = z
  .array(
    z.object({
      id: z.uuid(),
      generation: z.uuid(),
      version: z.uuid().nullable(),
      version_number: z.number().int().nullable(),
      body: z.string().min(1).max(1200),
      opening: openingSchema.nullish(),
      is_ocr: z.boolean().optional(),
      page_number: z.number().int().min(1).max(8000).nullish(),
      ordinal: z.number().int().positive(),
    }),
  )
  .max(8);

export async function indexedSearch(
  client: SupabaseClient<Database>,
  firmId: string,
  matterId: string,
  prompt: string,
  signal: AbortSignal,
  question?: string,
) {
  const res = await client.functions.invoke("matter-index", {
    body: { firmId, matterId, prompt, question },
    signal,
  });
  if (res.error) throw Error("Index unavailable");
  const results = rows.parse(res.data);
  if (!results.length) return [];
  const docs = await client
    .from("documents")
    .select("id,name,current_version_id,description")
    .eq("firm_id", firmId)
    .eq("matter_id", matterId)
    .neq("status", "archived")
    .in(
      "id",
      results.map((r) => r.id),
    )
    .abortSignal(signal);
  if (docs.error) throw Error("Access changed");
  return results.map((row, i): RetrievedMatterPassage => {
    const doc = docs.data.find((d) => d.id === row.id && d.current_version_id === row.version);
    if (!doc || (!row.version && !doc.description?.includes(row.body)))
      throw Error("Source changed");
    const page = row.version ? (row.page_number ?? null) : null;
    if (row.is_ocr && !page) throw Error("Missing OCR page");
    return {
      firmId,
      matterId,
      content: row.body,
      ...(row.version && row.opening ? { opening: row.opening } : {}),
      source: {
        sourceId: "S" + (i + 1),
        documentId: row.id,
        documentVersionId: row.version,
        chunkId: row.generation + "/" + row.ordinal,
        documentName: doc.name + (row.version ? " · v" + row.version_number : ""),
        ocr: row.is_ocr ?? false,
        pageStart: page,
        pageEnd: page,
        heading: page
          ? (row.is_ocr ? "OCR · " : "") + "Page " + page + " · excerpt " + row.ordinal
          : (row.version ? "File excerpt " : "Register description · excerpt ") + row.ordinal,
      },
    };
  });
}

const count = z.number().int().nonnegative();
const coverageSchema = z.object({
  total: count,
  ready: count,
  pending: count,
  failed: count,
  pages: count.optional(),
  processed: count.optional(),
  gaps: count.optional(),
  missing: z
    .array(z.object({ name: z.string(), pages: z.array(z.int().positive()).max(20), count }))
    .optional(),
});
export async function coverageForMatter(
  client: SupabaseClient<Database>,
  firmId: string,
  matterId: string,
  signal: AbortSignal,
) {
  const result = await client
    .rpc("ai_coverage", { _firm: firmId, _matter: matterId })
    .abortSignal(signal);
  if (result.error) throw Error("Coverage unavailable");
  return coverageSchema.parse(result.data);
}
