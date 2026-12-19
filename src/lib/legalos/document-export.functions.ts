import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { exportRequest, registerCsv } from "./document-export";

export const exportDocumentRegister = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => exportRequest.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const result = await context.supabase
      .rpc("export_document_register", {
        _firm_id: data.firmId,
        _search: data.search,
        _filters: data.filters,
      })
      .abortSignal(getRequest().signal);
    if (result.error)
      return {
        error: result.error.code === "54000" ? ("size" as const) : ("unavailable" as const),
      };
    try {
      return { csv: registerCsv(result.data, data.expected, data.sortBy) };
    } catch {
      return { error: "changed" as const };
    }
  });
