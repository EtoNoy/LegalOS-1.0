import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { history } from "./cost-review";

export const loadCosts = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z.strictObject({ firmId: z.uuid(), matterId: z.uuid(), clientId: z.uuid() }).parse(input),
  )
  .handler(async ({ data: { firmId, matterId, clientId }, context: { supabase: db } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    async function verify() {
      const [role, access, matter] = await Promise.all([
        db.rpc("has_firm_role", { _firm: firmId, _roles: ["owner", "solicitor"] }),
        db.rpc("can_access_matter", { _matter_id: matterId }),
        db
          .from("matters")
          .select("title,reference")
          .eq("firm_id", firmId)
          .eq("client_id", clientId)
          .eq("id", matterId)
          .single(),
      ]);
      if (role.error || !role.data || access.error || !access.data || matter.error || !matter.data)
        throw Error("Billing scope unavailable.");
      return [matter.data.reference, matter.data.title].filter(Boolean).join(" / ");
    }
    await verify();
    const result = await db
      .from("invoices")
      .select(
        "id,number,issued_on,status,currency,amount_cents,subtotal_cents,tax_cents,invoice_items(position,description,line_total_cents),time_invoice_links(position)",
        { count: "exact" },
      )
      .eq("firm_id", firmId)
      .eq("matter_id", matterId)
      .neq("status", "void")
      .order("issued_on", { ascending: false })
      .order("id")
      .limit(1000);
    if (result.error) throw Error("Invoice history unavailable.");
    const matter = await verify();
    try {
      return { matter, rows: history(result.data, result.count) };
    } catch {
      throw Error("Cannot verify all invoice lines.");
    }
  });
