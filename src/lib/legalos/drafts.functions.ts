import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { readInput, saveInput, assistInput } from "./drafts";
export const readWorkingDraft = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((q) => readInput.parse(q))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      return await (await import("./drafts.server")).readDraft(context.supabase, data);
    } catch {
      throw Error("Draft unavailable");
    }
  });
export const saveWorkingDraft = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((q) => saveInput.parse(q))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return (await import("./drafts.server")).saveDraft(context.supabase, data);
  });
export const proposeDraft = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((q) => assistInput.parse(q))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      return await (
        await import("./drafts.server")
      ).assist(context.supabase, context.userId, data, getRequest().signal);
    } catch {
      throw Error("Suggestion unavailable");
    }
  });
