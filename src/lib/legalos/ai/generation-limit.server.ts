import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { takeGenerationSlot } from "./gateway.server";

type Limits = Database & {
  public: {
    Functions: {
      consume_matter_ai_generation_slot: {
        Args: { _firm: string; _matter: string };
        Returns: boolean;
      };
    };
  };
};

// Always use the caller's session. The DB derives the actor and checks access.
// A missing RPC, malformed response or network error must stop generation.
export async function reserveGeneration(
  client: SupabaseClient<Database>,
  actor: string,
  firmId: string,
  matterId: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  takeGenerationSlot(actor);
  const api = client as unknown as SupabaseClient<Limits>;
  let allowed: boolean | null;
  try {
    const { data, error } = await api
      .rpc("consume_matter_ai_generation_slot", { _firm: firmId, _matter: matterId })
      .abortSignal(signal);
    allowed = error ? null : data;
  } catch {
    allowed = null;
  }
  signal.throwIfAborted();
  if (allowed === false) throw Error("Rate limited");
  if (allowed !== true) throw Error("Unavailable");
}
