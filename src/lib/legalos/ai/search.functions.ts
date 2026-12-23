import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { conversationInput } from "./conversation";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "../auth-attachment";

export const searchMatter = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => conversationInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const { search } = await import("./search.server");
      return await search(
        context.supabase,
        context.userId,
        data,
        AbortSignal.any([getRequest().signal, AbortSignal.timeout(90000)]),
      );
    } catch {
      throw Error("Matter search unavailable. Check access and test workspace configuration.");
    }
  });
