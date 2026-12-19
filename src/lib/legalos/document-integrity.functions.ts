import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";

const scope = z.object({ firmId: z.uuid(), documentId: z.uuid(), versionId: z.uuid() }).strict();

export const checkDocumentVersion = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => scope.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const signal = AbortSignal.any([getRequest().signal, AbortSignal.timeout(30_000)]);
    const { verifyStoredVersion } = await import("./document-integrity.server");
    return verifyStoredVersion(context.supabase, data, context.userId, signal);
  });
