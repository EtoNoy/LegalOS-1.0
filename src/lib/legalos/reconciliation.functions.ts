import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { attachFirmSession } from "./auth-attachment";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { reconcile, reportRequest } from "./reconciliation";

export const getReconciliation = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => reportRequest.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const permission = await context.supabase.rpc("has_firm_role", {
      _firm: data.firmId,
      _roles: ["owner", "solicitor"],
    });
    if (permission.error || !permission.data) throw new Error("Billing access required.");
    // A left embed keeps missing or inaccessible invoices detectable.
    const result = await context.supabase
      .from("payments")
      .select("id,paid_on,method,amount_cents,invoices(number,currency)", { count: "exact" })
      .eq("firm_id", data.firmId)
      .gte("paid_on", data.from)
      .lte("paid_on", data.to)
      .order("paid_on")
      .order("id")
      .limit(1000);
    if (result.error || !result.data)
      throw new Error("Unable to read payments. Check billing access.");
    return reconcile(result.data, result.count);
  });
