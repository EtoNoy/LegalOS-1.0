import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { graphPage, type graphQuery, type Decision } from "./graph";

type Scope = { _firm: string; _matter: string };
// Generated PostgreSQL RPC arguments do not expose SQL nullability. Keep the explicit nullable contract.
type Api = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & {
    Functions: Omit<Database["public"]["Functions"], "ai_graph" | "ai_decide"> & {
      ai_graph: {
        Args: Scope & { _history: boolean; _offset: number; _filter: string };
        Returns: unknown;
      };
      ai_decide: {
        Args: Scope & {
          _edge: string;
          _expected: number;
          _verdict: string;
          _correction: string | null;
        };
        Returns: number;
      };
    };
  };
};
function scoped(client: SupabaseClient<Database>, firm: string) {
  if (process.env["LEGALOS_AI_TEST_FIRM"] !== firm || process.env["LEGALOS_HOSTED_INDEX"] !== "1")
    throw Error("Unavailable");
  return client as unknown as SupabaseClient<Api>;
}
export async function graph(
  client: SupabaseClient<Database>,
  q: z.infer<typeof graphQuery>,
  signal: AbortSignal,
) {
  const { data, error } = await scoped(client, q.firmId)
    .rpc("ai_graph", {
      _firm: q.firmId,
      _matter: q.matterId,
      _history: q.history,
      _offset: q.offset,
      _filter: q.filter,
    })
    .abortSignal(signal);
  const page = graphPage.safeParse(data);
  if (error || !page.success) throw Error("Graph unavailable");
  return page.data;
}
export async function decide(client: SupabaseClient<Database>, q: Decision, signal: AbortSignal) {
  const { data, error } = await scoped(client, q.firmId)
    .rpc("ai_decide", {
      _firm: q.firmId,
      _matter: q.matterId,
      _edge: q.edge,
      _expected: q.expected,
      _verdict: q.verdict,
      _correction: q.correction,
    })
    .abortSignal(signal);
  if (error || data !== q.expected + 1) throw Error("Review unavailable");
  return data;
}
