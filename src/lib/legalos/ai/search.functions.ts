import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "../auth-attachment";

const schema = z.strictObject({
  firmId: z.uuid(),
  matterId: z.uuid(),
  prompt: z.string().trim().min(1).max(500),
  generate: z.boolean(),
  reviewed: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});
export const searchMatter = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => schema.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const { search } = await import("./search.server");
      return await search(
        context.supabase,
        context.userId,
        data,
        AbortSignal.any([getRequest().signal, AbortSignal.timeout(30000)]),
      );
    } catch {
      throw Error("Matter search unavailable. Check access and test workspace configuration.");
    }
  });
