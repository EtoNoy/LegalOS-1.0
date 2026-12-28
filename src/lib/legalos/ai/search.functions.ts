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
export const evidenceTask = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z
      .strictObject({
        firmId: z.uuid(),
        matterId: z.uuid(),
        version: z.uuid(),
        generation: z.uuid(),
        ordinal: z.int().positive(),
        task: z.uuid(),
        title: z.string().trim().min(1).max(200),
        assignee: z.uuid(),
        due: z.iso.datetime().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data: q, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { taskApi } = await import("./evidence-tasks.server");
    const { error, data } = await taskApi(context.supabase).rpc("evidence_task_create", {
      _firm: q.firmId,
      _matter: q.matterId,
      _task: q.task,
      _version: q.version,
      _generation: q.generation,
      _ordinal: q.ordinal,
      _title: q.title,
      _assignee: q.assignee,
      _due: q.due,
    });
    if (error || data !== q.task)
      throw Error("Check matter access, assignment and source version.");
    return data;
  });

export const evidenceAssignees = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => z.strictObject({ firmId: z.uuid(), matterId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { loadFirmMemberDirectory } = await import("../member-directory");
    const members = await loadFirmMemberDirectory(context.supabase, data.firmId);
    const access = await context.supabase.rpc("record_matter_ai_access", {
      _firm: data.firmId,
      _matter: data.matterId,
      _versions: [],
      _phase: "read",
    });
    if (access.error || !access.data) throw Error("Unavailable");
    return members
      .filter((m) => m.status === "active" && m.role !== "staff")
      .map((m) => ({ id: m.user_id, name: m.full_name || m.email || m.role }));
  });

export const searchFirmEvidence = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z.strictObject({ firmId: z.uuid(), question: z.string().trim().min(2).max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (
      process.env["LEGALOS_HOSTED_INDEX"] !== "1" ||
      process.env["LEGALOS_AI_TEST_FIRM"] !== data.firmId
    )
      throw Error("Index unavailable");
    const { evidenceTerms, evidenceRows, rankEvidence, currentEvidence } =
      await import("./firm-evidence");
    const { data: rows, error } = await context.supabase.functions.invoke("matter-index", {
      body: { firmId: data.firmId, scope: "firm", ...evidenceTerms(data.question) },
      signal: AbortSignal.any([getRequest().signal, AbortSignal.timeout(30000)]),
    });
    if (error) throw Error("Index unavailable");
    const hits = evidenceRows.parse(rows);
    if (!hits.length) return [];
    const { data: visible, error: accessError } = await context.supabase
      .from("documents")
      .select("id,current_version_id,matter_id")
      .eq("firm_id", data.firmId)
      .neq("status", "archived")
      .in("id", [...new Set(hits.map((hit) => hit.id))]);
    if (accessError || !visible) throw Error("Index unavailable");
    const role = await context.supabase.rpc("has_firm_role", {
      _firm: data.firmId,
      _roles: ["owner", "solicitor"],
    });
    if (role.error || role.data !== true) throw Error("Index unavailable");
    return rankEvidence(data.question, currentEvidence(hits, visible));
  });

export const discoverWorkspace = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z.strictObject({ firmId: z.uuid(), question: z.string().trim().min(2).max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { discovered, discoveryTerms } = await import("./discovery");
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      name: "workspace_discovery",
      args: { _firm: string; _terms: string },
    ) => Promise<{ data: unknown; error: unknown }>;
    const result = await rpc("workspace_discovery", {
      _firm: data.firmId,
      _terms: discoveryTerms(data.question),
    });
    if (result.error) throw Error("Search unavailable");
    return discovered.parse(result.data);
  });
