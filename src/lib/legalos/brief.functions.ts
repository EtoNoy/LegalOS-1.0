import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";

export const briefSources = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z
      .object({
        firmId: z.uuid(),
        clientId: z.uuid(),
        matterId: z.uuid(),
        offset: z.number().int().min(0).default(0),
        ids: z.array(z.uuid()).min(1).max(20).optional(),
      })
      .parse(input),
  )
  .handler(
    async ({ data: { firmId, clientId, matterId, offset, ids }, context: { supabase: db } }) => {
      setResponseHeader("Cache-Control", "private, no-store");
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
        throw Error("Matter unavailable");
      let query = db
        .from("documents")
        .select("id,name,current_version_id", { count: "exact" })
        .eq("firm_id", firmId)
        .eq("matter_id", matterId)
        .eq("client_id", clientId)
        .neq("status", "archived")
        .eq("mime_type", "application/pdf")
        .not("current_version_id", "is", null)
        .order("name")
        .order("id");
      if (ids) query = query.in("id", ids);
      else query = query.range(offset, offset + 49);
      const docs = await query;
      if (docs.error || docs.count === null || (ids && docs.data.length !== ids.length))
        throw Error("Documents unavailable");
      const versions = docs.data.length
        ? await db
            .from("document_versions")
            .select("id,document_id,version_number,file_size,content_sha256")
            .eq("firm_id", firmId)
            .eq("status", "available")
            .eq("mime_type", "application/pdf")
            .in(
              "id",
              docs.data.map((d) => d.current_version_id!),
            )
        : { data: [], error: null };
      if (versions.error) throw Error("Versions unavailable");
      const files = docs.data.flatMap((d) => {
        const v = versions.data.find(
          (v) => v.id === d.current_version_id && v.document_id === d.id,
        );
        return v?.file_size && v.file_size > 0 && v.content_sha256
          ? [
              {
                id: d.id,
                name: d.name,
                version: v.version_number,
                versionId: v.id,
                size: v.file_size,
                hash: v.content_sha256,
              },
            ]
          : [];
      });
      if (ids && files.length !== ids.length) throw Error("Selection changed");
      return { files, total: docs.count, matter: matter.data };
    },
  );
