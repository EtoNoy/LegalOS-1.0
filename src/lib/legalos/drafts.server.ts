import { resolveFacts } from "./draft-evidence";
import { graph } from "./ai/graph.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { z } from "zod";
import { configuredGateway, draftCompletion, takeGenerationSlot } from "./ai/gateway.server";
import { draftHead, draftRecord, type readInput, type saveInput, type Assist } from "./drafts";

type Scope = { _firm: string; _matter: string };
type Api = Database & {
  public: {
    Functions: {
      drafting_read: {
        Args: Scope & { _draft: string | null; _revision: number | null };
        Returns: Json;
      };
      drafting_save: {
        Args: Scope & { _draft: string; _expected: number; _title: string; _body: Json };
        Returns: number;
      };
      consume_matter_ai_generation_slot: {
        Args: Scope;
        Returns: boolean;
      };
    };
  };
};
type Client = SupabaseClient<Database>;
const api = (client: Client) => client as unknown as SupabaseClient<Api>;
export function destination(firm: string) {
  if (process.env["LEGALOS_AI_TEST_FIRM"] !== firm) return null;
  const config = configuredGateway();
  return config ? config.id + " · " + config.model : null;
}
export async function readDraft(client: Client, q: z.infer<typeof readInput>) {
  const { data, error } = await api(client).rpc("drafting_read", {
    _firm: q.firmId,
    _matter: q.matterId,
    _draft: q.draft ?? null,
    _revision: q.revision ?? null,
  });
  if (error) throw Error("Unavailable");
  const label = await client
    .from("matters")
    .select("title,reference")
    .eq("firm_id", q.firmId)
    .eq("id", q.matterId)
    .single();
  if (!label.data) throw Error("Unavailable");
  const matter = [label.data.reference, label.data.title].filter(Boolean).join(" · ");
  return q.draft
    ? { matter, record: draftRecord.parse(data), heads: [], destination: destination(q.firmId) }
    : {
        matter,
        record: null,
        heads: draftHead.array().parse(data),
        destination: destination(q.firmId),
      };
}
export async function saveDraft(client: Client, q: z.infer<typeof saveInput>) {
  const { data, error } = await api(client).rpc("drafting_save", {
    _firm: q.firmId,
    _matter: q.matterId,
    _draft: q.draft,
    _expected: q.expected,
    _title: q.title,
    _body: q.body,
  });
  if (error?.message === "Draft changed") return { conflict: true, revision: q.expected };
  if (error || data !== q.expected + 1) throw Error("Save failed");
  return { conflict: false, revision: data };
}
export async function assist(client: Client, actor: string, q: Assist, signal: AbortSignal) {
  if (q.destination !== destination(q.firmId)) throw Error("Unavailable");
  const picks = q.evidence ?? [];
  const review = () =>
    resolveFacts(picks, (offset) =>
      graph(
        client,
        { firmId: q.firmId, matterId: q.matterId, history: false, filter: "", offset },
        signal,
      ),
    );
  const check = async (phase: string) => {
    const { data, error } = await client
      .rpc("record_matter_ai_access", {
        _firm: q.firmId,
        _matter: q.matterId,
        _versions: [...new Set(picks.map((r) => r.version))],
        _phase: phase,
      })
      .abortSignal(signal);
    if (error || !data) throw Error("Unavailable");
  };
  takeGenerationSlot(actor);
  if (process.env["LEGALOS_AI_DISTRIBUTED_LIMITS"] === "1") {
    const { data: allowed, error: limitError } = await api(client)
      .rpc("consume_matter_ai_generation_slot", {
        _firm: q.firmId,
        _matter: q.matterId,
      })
      .abortSignal(signal);
    if (limitError || allowed !== true) throw new Error("Unavailable");
  }
  const facts = await review();
  await check(facts.length ? "gateway" : "read");
  const { instruction, selection, before, after } = q;
  const text = await draftCompletion(
    q.destination,
    JSON.stringify({
      ...(facts.length ? { facts } : {}),
      task: q.review ? "review" : selection ? "rewrite" : "generate",
      instruction,
      selection,
      before,
      after,
    }),
    signal,
  );
  if (JSON.stringify(facts) !== JSON.stringify(await review())) throw Error("Evidence changed");
  await check("return");
  return text;
}
