import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";

const offset = z.number().int().min(0).max(10000000).default(0);
export const profileRequest = z
  .object({
    firmId: z.uuid(),
    clientId: z.uuid(),
    matterId: z.uuid().optional(),
    matterOffset: offset,
    invoiceOffset: offset,
    taskOffset: offset,
    documentOffset: offset,
  })
  .refine(
    (data) => !data.matterId || data.matterOffset === 0,
    "A focused matter cannot have a page offset.",
  )
  .refine(
    (data) => data.matterId || (!data.taskOffset && !data.documentOffset),
    "Select a matter before paging tasks or documents.",
  );
type Scope = z.output<typeof profileRequest>;
type Db = SupabaseClient<Database>;

export function matterPage(db: Db, scope: Scope) {
  const query = db
    .from("matters")
    .select(
      "id,firm_id,client_id,reference,title,practice_area,status,responsible_user_id,opened_on,court,charges,bail_status,legal_aid_status,legal_aid_reference,created_at",
      { count: "exact" },
    )
    .eq("firm_id", scope.firmId)
    .eq("client_id", scope.clientId);
  if (scope.matterId) query.eq("id", scope.matterId);
  return query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(scope.matterOffset, scope.matterOffset + 99);
}

export function invoicePage(db: Db, scope: Scope, matters: string[]) {
  const query = db
    .from("invoices")
    .select("id,firm_id,matter_id,number,amount_cents,currency,status,due_on,created_at", {
      count: "exact",
    })
    .eq("firm_id", scope.firmId);
  if (scope.matterId) {
    if (!matters.includes(scope.matterId)) throw new Error("Matter unavailable.");
    query.eq("matter_id", scope.matterId);
  } else {
    // Client-only invoices are independent of the current matter page.
    const clientOnly = `and(client_id.eq.${scope.clientId},matter_id.is.null)`;
    query.or(matters.length ? `${clientOnly},matter_id.in.(${matters.join(",")})` : clientOnly);
  }
  return query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(scope.invoiceOffset, scope.invoiceOffset + 199);
}

export const finderRequest = z
  .object({
    firmId: z.uuid(),
    clientId: z.uuid(),
    offset,
    search: z.string().trim().max(100),
    status: z.enum(["all", "open", "new", "in_progress", "awaiting_client", "in_review", "closed"]),
  })
  .strict();

export async function findMatters(db: Db, scope: z.output<typeof finderRequest>) {
  const client = await db
    .from("clients")
    .select("id")
    .eq("firm_id", scope.firmId)
    .eq("id", scope.clientId)
    .maybeSingle();
  if (client.error || !client.data) throw new Error("Client unavailable.");
  const query = db
    .from("matters")
    .select("id,title,reference,practice_area,status", { count: "exact" })
    .eq("firm_id", scope.firmId)
    .eq("client_id", scope.clientId);
  if (scope.status === "open") query.neq("status", "closed");
  else if (scope.status !== "all") query.eq("status", scope.status);
  // Keep the PostgREST grammar fixed. Treat separators as word boundaries.
  const terms = scope.search.split(/[^\p{L}\p{N}\p{M}-]+/u).filter(Boolean);
  if (scope.search && !terms.length) throw new Error("Enter a title, reference or practice area.");
  if (terms.length > 10) throw new Error("Search with up to ten words.");
  for (const term of terms)
    query.or(
      ["title", "reference", "practice_area"].map((key) => key + ".ilike.*" + term + "*").join(","),
    );
  const result = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(scope.offset, scope.offset + 19);
  if (result.error || result.count === null || !result.data)
    throw new Error("Unable to search matters. Try again from the first page.");
  return { records: result.data, total: result.count };
}

export function upcomingCourtEvent(db: Db, firmId: string, matterId: string, asOf: string) {
  return db
    .from("matter_events")
    .select("id,title,kind,starts_at,court,location,status")
    .eq("firm_id", firmId)
    .eq("matter_id", matterId)
    .eq("status", "scheduled")
    .gte("starts_at", asOf)
    .order("starts_at")
    .order("id")
    .limit(1)
    .maybeSingle();
}
