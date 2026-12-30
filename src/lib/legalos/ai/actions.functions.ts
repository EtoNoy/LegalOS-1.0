import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "../auth-attachment";

const steps = z
  .array(z.strictObject({ title: z.string().trim().min(1).max(200), due_at: z.iso.datetime() }))
  .min(2)
  .max(5);
const decision = z.strictObject({ request: z.uuid(), approve: z.boolean(), steps });
const scope = z.strictObject({
  firmId: z.uuid(),
  matterId: z.uuid(),
  decision: decision.optional(),
});
const receipt = z.object({
  request_id: z.uuid(),
  decided_at: z.string(),
  approved: z.boolean(),
  steps,
  task_ids: z.array(z.uuid()),
});
export type Decision = z.infer<typeof decision>;
export type Receipt = z.infer<typeof receipt>;
type Schema = {
  public: {
    Tables: {
      ask_actions: {
        Row: Receipt & { firm_id: string; matter_id: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: {
      decide_ask_plan: {
        Args: {
          _firm: string;
          _matter: string;
          _request: string;
          _approve: boolean;
          _steps: Decision["steps"];
        };
        Returns: string[];
      };
    };
  };
};
export const askActions = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => scope.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const client = context.supabase as unknown as SupabaseClient<Schema>;
    const { firmId, matterId, decision: d } = data;
    if (d) {
      const result = await client.rpc("decide_ask_plan", {
        _firm: firmId,
        _matter: matterId,
        _request: d.request,
        _approve: d.approve,
        _steps: d.steps,
      });
      if (result.error || result.data?.length !== (d.approve ? d.steps.length : 0))
        throw Error("Decision could not be confirmed");
      return { rows: [] as Receipt[], ids: result.data };
    }
    const result = await client
      .from("ask_actions")
      .select("request_id,decided_at,approved,steps,task_ids")
      .eq("firm_id", firmId)
      .eq("matter_id", matterId)
      .order("decided_at", { ascending: false })
      .limit(20);
    if (result.error) throw Error("History unavailable");
    return { rows: z.array(receipt).parse(result.data), ids: [] as string[] };
  });
