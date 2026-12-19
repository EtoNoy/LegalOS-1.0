import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { registerTerm } from "./register-search";
export const findRegisterDocuments = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z
      .strictObject({
        firmId: z.uuid(),
        matterId: z.uuid(),
        ids: z.array(z.uuid()).min(1).max(101).optional(),
        search: registerTerm,
        offset: z.number().int().min(0).max(10000000),
      })
      .parse(input),
  )
  .handler(
    async ({ context: { supabase: db }, data: { firmId, matterId, search, offset, ids } }) => {
      setResponseHeader("Cache-Control", "private, no-store");
      const [access, matter] = await Promise.all([
        db.rpc("can_access_matter", { _matter_id: matterId }),
        db.from("matters").select("id").eq("firm_id", firmId).eq("id", matterId).single(),
      ]);
      if (access.error || !access.data || matter.error || !matter.data)
        throw Error("Matter unavailable.");
      let query = db
        .from("documents")
        .select("id,name,category,created_at", { count: "exact" })
        .eq("firm_id", firmId)
        .eq("matter_id", matterId);
      if (ids) query = query.in("id", ids);
      else if (search) query = query.filter("name", "imatch", "***=" + search);
      const result = await query
        .order("name")
        .order("id")
        .range(offset, offset + (ids ? 100 : 19));
      if (result.error || result.count === null) throw Error("Document list unavailable.");
      return { documents: result.data, total: result.count };
    },
  );
