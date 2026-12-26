import { graphQuery, decisionInput } from "./graph";
import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { conversationInput } from "./conversation";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "../auth-attachment";

export const searchMatter = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    conversationInput
      .omit({ previousQuestions: true })
      .extend({ threadId: z.uuid(), turnId: z.uuid(), assessment: z.boolean().optional() })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const { search } = await import("./search.server");
      const { saveTurn, priorQuestions } = await import("./memory.server");
      const previousQuestions = await priorQuestions(context.supabase, data);
      const result = await search(
        context.supabase,
        context.userId,
        { ...data, previousQuestions },
        AbortSignal.any([getRequest().signal, AbortSignal.timeout(90000)]),
      );

      await saveTurn(context.supabase, data, result);
      return { ...result, previousQuestions };
    } catch {
      throw Error("Matter search unavailable. Check access and test workspace configuration.");
    }
  });

export const loadMatterWorkspace = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => z.strictObject({ firmId: z.uuid(), matterId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const { workspace } = await import("./memory.server");
      return await workspace(context.supabase, data);
    } catch {
      throw Error("Workspace unavailable");
    }
  });

export const loadIntelligence = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => z.strictObject({ firmId: z.uuid(), matterId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const { intelligence } = await import("./intelligence.server");
      return await intelligence(
        context.supabase,
        data,
        AbortSignal.any([getRequest().signal, AbortSignal.timeout(30000)]),
      );
    } catch {
      throw Error("Matter intelligence unavailable");
    }
  });

export const loadGraph = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => graphQuery.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { graph } = await import("./graph.server");
    return graph(
      context.supabase,
      data,
      AbortSignal.any([getRequest().signal, AbortSignal.timeout(30000)]),
    );
  });

export const reviewClaim = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => decisionInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { decide } = await import("./graph.server");
    return decide(
      context.supabase,
      data,
      AbortSignal.any([getRequest().signal, AbortSignal.timeout(30000)]),
    );
  });
