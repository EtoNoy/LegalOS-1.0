import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { PARTY_ROLES } from "./party-utils";

export const partyPageInput = z
  .object({
    firmId: z.uuid(),
    matterId: z.uuid(),
    offset: z.number().int().min(0).max(10000000).default(0),
    name: z
      .string()
      .trim()
      .max(200)
      .refine((value) => !value.includes("*"), "Search without asterisks.")
      .default(""),
    role: z.enum(["all", ...PARTY_ROLES]).default("all"),
  })
  .strict();

const records = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    role: z.string(),
    notes: z.string().nullable(),
    created_at: z.string(),
    email: z.string().nullable().default(null),
    phone: z.string().nullable().default(null),
  }),
);
export async function partyPage(
  db: SupabaseClient<Database>,
  scope: z.output<typeof partyPageInput>,
) {
  const load = (legacy: boolean) => {
    const fields = legacy
      ? "id,name,role,notes,created_at"
      : "id,name,role,notes,email,phone,created_at";
    const query = db
      .from("matter_parties")
      .select(fields, { count: "exact" })
      .eq("firm_id", scope.firmId)
      .eq("matter_id", scope.matterId);
    if (scope.role !== "all") query.eq("role", scope.role);
    if (scope.name) {
      // PostgREST treats percent and underscore as LIKE wildcards.
      const pattern = scope.name.replace(/[\\%_*]/g, (c) => "\\" + c);
      query.ilike("name", "%" + pattern + "%");
    }
    return query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(scope.offset, scope.offset + 49);
  };
  let result = await load(false);
  if (result.error && ["42703", "PGRST204"].includes(result.error.code)) result = await load(true);
  if (result.error || result.count === null)
    throw new Error("People unavailable. Refresh the list and check your access.");
  const parsed = records.safeParse(result.data);
  if (!parsed.success)
    throw new Error("People unavailable. Refresh the list and check your access.");
  return { total: result.count, records: parsed.data };
}
