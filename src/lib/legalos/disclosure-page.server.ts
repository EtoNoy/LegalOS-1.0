import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";

export const disclosurePageInput = z
  .object({
    firmId: z.uuid(),
    matterId: z.uuid(),
    today: z.iso.date(),
    view: z.enum(["all", "outstanding", "received", "overdue"]),
    offset: z.number().int().min(0).max(10000000),
  })
  .strict();
type Scope = z.output<typeof disclosurePageInput>;
export async function disclosurePage(db: SupabaseClient<Database>, scope: Scope) {
  const make = (view: Scope["view"], head: boolean) => {
    const query = db
      .from("matter_disclosure_items")
      .select(
        "id,matter_id,title,description,source,status,requested_on,due_on,received_on,document_id,notes,created_at,updated_at",
        { count: "exact", head },
      )
      .eq("firm_id", scope.firmId)
      .eq("matter_id", scope.matterId);
    if (view === "received") query.eq("status", "received");
    if (view === "outstanding" || view === "overdue")
      query.in("status", ["requested", "part_received"]);
    if (view === "overdue") query.lt("due_on", scope.today);
    return query;
  };
  const page = make(scope.view, false);
  if (scope.view === "overdue" || scope.view === "outstanding")
    page.order("due_on", { ascending: true, nullsFirst: false });
  const result = await page
    .order("requested_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(scope.offset, scope.offset + 99);
  if (result.error || result.count === null)
    throw new Error("Disclosure list unavailable. Refresh the register.");
  const count = async (view: Scope["view"]) => {
    if (scope.view === view) return result.count!;
    const stats = await make(view, true);
    if (stats.error || stats.count === null)
      throw new Error("Disclosure totals unavailable. Refresh the register.");
    return stats.count;
  };
  const [total, outstanding, received, overdue] = await Promise.all([
    count("all"),
    count("outstanding"),
    count("received"),
    count("overdue"),
  ]);
  return {
    records: result.data,
    matched: result.count,
    summary: { total, outstanding, received, overdue },
  };
}
