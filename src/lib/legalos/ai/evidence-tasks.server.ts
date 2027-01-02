import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
// Generated PostgreSQL RPC arguments do not expose SQL nullability. Keep the explicit nullable contract.
type Api = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & {
    Functions: Omit<Database["public"]["Functions"], "evidence_task_links" | "evidence_task_create"> & {
      evidence_task_links: { Args: { _firm: string; _tasks: string[] }; Returns: unknown };
      evidence_task_create: {
        Args: {
          _firm: string;
          _matter: string;
          _task: string;
          _version: string;
          _generation: string;
          _ordinal: number;
          _title: string;
          _assignee: string;
          _due: string | null;
        };
        Returns: string;
      };
    };
  };
};
export function taskApi(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<Api>;
}
export async function evidenceLinks(
  client: SupabaseClient<Database>,
  firmId: string,
  ids: string[],
) {
  if (!ids.length) return {};
  const { error, data } = await taskApi(client).rpc("evidence_task_links", {
    _firm: firmId,
    _tasks: ids,
  });
  if (error) throw Error("Source links unavailable");
  return z
    .record(
      z.uuid(),
      z.object({
        version: z.uuid(),
        number: z.int(),
        page: z.int().nullable(),
        ordinal: z.int(),
        current: z.boolean(),
      }),
    )
    .parse(data);
}
