import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { attachFirmSession } from "./auth-attachment";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { receivables, sum } from "./receivables";
export const loadReceivables = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => z.strictObject({ firmId: z.uuid(), today: z.iso.date() }).parse(input))
  .handler(async ({ context: { supabase: db }, data: { firmId, today } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const role = await db.rpc("has_firm_role", { _firm: firmId, _roles: ["owner", "solicitor"] });
    if (role.error || !role.data) throw Error("Billing access required.");
    // One RLS snapshot. The second embed detects payment arrays truncated by the API row limit.
    const result = await db
      .from("invoices")
      .select(
        "id,number,amount_cents,currency,issued_on,due_on,status,client_id,clients(name),matter_id,matters(reference,client_id,clients(name)),firms(name),payments(amount_cents),counts:payments(count)",
        { count: "exact" },
      )
      .eq("firm_id", firmId)
      .not("status", "in", "(draft,paid,void)")
      .order("id")
      .limit(1000);
    if (result.error || !result.data || result.count !== result.data.length)
      throw Error("Complete invoice list unavailable.");
    try {
      const rows = receivables(result.data, result.count, today);
      for (const code of new Set(rows.map((r) => r.currency)))
        sum(rows.filter((r) => r.currency === code).map((r) => r.balance));
      return rows;
    } catch {
      throw Error("Unable to verify open balances.");
    }
  });
