import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "../auth-attachment";
export const dailyBrief = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z
      .strictObject({
        firmId: z.uuid(),
        matterId: z.uuid(),
        zone: z.string().min(1).max(100),
        reviewed: z
          .string()
          .regex(/^[0-9a-f]{64}$/)
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const { brief } = await import("./daily.server");
      return await brief(
        context.supabase,
        context.userId,
        data,
        AbortSignal.any([getRequest().signal, AbortSignal.timeout(90000)]),
      );
    } catch {
      throw Error("Brief unavailable. Check access and refresh the sources.");
    }
  });
