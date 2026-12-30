import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "../auth-attachment";

const questions = z.array(z.string().trim().min(1).max(500)).min(1).max(6);
const entry = z.object({
  id: z.uuid(),
  at_time: z.string(),
  questions,
  matter: z.uuid().nullable(),
  title: z.string().nullable(),
});
export type HistoryEntry = z.infer<typeof entry>;
const request = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("search"),
    firmId: z.uuid(),
    term: z.string().trim().max(120),
    offset: z.int().min(0).max(10000),
  }),
  z.strictObject({ action: z.literal("save"), firmId: z.uuid(), id: z.uuid(), questions }),
  z.strictObject({ action: z.literal("delete"), firmId: z.uuid(), id: z.uuid() }),
]);
type Insert = { id: string; firm_id: string; questions: string[] };
type Schema = {
  public: {
    Tables: {
      ask_history: {
        Row: Insert & { created_at: string; actor_id: string };
        Insert: Insert;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: {
      search_ask_history: {
        Args: { _firm: string; _term: string; _offset: number; _matters: boolean };
        Returns: HistoryEntry[];
      };
    };
  };
};
export const askHistory = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => request.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const client = context.supabase as unknown as SupabaseClient<Schema>;
    if (data.action === "search") {
      const result = await client.rpc("search_ask_history", {
        _firm: data.firmId,
        _term: data.term,
        _offset: data.offset,
        _matters: process.env["LEGALOS_AI_TEST_FIRM"] === data.firmId,
      });
      if (result.error || !result.data) throw Error("History unavailable");
      return {
        rows: result.data.slice(0, 20).flatMap((row) => {
          const parsed = entry.safeParse(row);
          return parsed.success ? [parsed.data] : [];
        }),
        more: result.data.length > 20 && data.offset < 10000,
      };
    }
    const table = client.from("ask_history");
    const key = { firm_id: data.firmId, id: data.id };
    if (data.action === "save") {
      const result = await table
        .insert({ ...key, questions: data.questions })
        .select("id")
        .single();
      if (result.error) {
        // A lost acknowledgement can be retried with the same id and same content.
        if (result.error.code !== "23505") throw Error("Save unavailable");
        const saved = await client.from("ask_history").select("questions").match(key).single();
        if (saved.error || JSON.stringify(saved.data.questions) !== JSON.stringify(data.questions))
          throw Error("Save unavailable");
      }
    } else {
      const result = await table.delete().match(key).select("id").single();
      if (result.error) throw Error("Delete unavailable");
    }
    return { rows: [] as HistoryEntry[], more: false };
  });
