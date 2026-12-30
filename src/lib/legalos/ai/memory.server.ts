import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { search } from "./search.server";
import { z } from "zod";
import { makeBrief } from "./brief";

type Client = SupabaseClient<Database>;
type Scope = { firmId: string; matterId: string };
const citations = z.array(z.object({ version: z.uuid(), label: z.string().max(1500) })).max(12);
type Row = {
  firm_id: string;
  matter_id: string;
  thread_id: string;
  turn_id: string;
  question: string;
  answer: string | null;
  versions: string[];
  sources: z.infer<typeof citations>;
};
// Additional table pending regeneration of the shared Supabase snapshot.
function turns(client: Client) {
  type Tables = {
    public: {
      Tables: {
        matter_ai_turns: {
          Row: Row & { created_at: string; actor_id: string };
          Insert: Row;
          Update: Pick<Row, "versions" | "sources" | "answer">;
          Relationships: [];
        };
      };
      Views: Record<never, never>;
      Functions: Record<never, never>;
    };
  };
  return (client as unknown as SupabaseClient<Tables>).from("matter_ai_turns");
}

export async function saveTurn(
  client: Client,
  input: Scope & { threadId: string; turnId: string; prompt: string; generate: boolean },
  result: Awaited<ReturnType<typeof search>>,
) {
  const key = {
    firm_id: input.firmId,
    matter_id: input.matterId,
    thread_id: input.threadId,
    turn_id: input.turnId,
  };
  const versions = [
    ...new Set(
      result.passages.flatMap(({ source: s }) =>
        s.documentVersionId ? [s.documentVersionId] : [],
      ),
    ),
  ];
  const sources = result.passages.flatMap(({ source: s }) =>
    s.documentVersionId && result.cited.includes(s.sourceId)
      ? [
          {
            version: s.documentVersionId,
            label: [s.sourceId, s.documentName, s.heading]
              .filter(Boolean)
              .join(" · ")
              .slice(0, 1500),
          },
        ]
      : [],
  );
  const body = { versions, sources, answer: result.answer };
  const op = input.generate
    ? turns(client).update(body).match(key)
    : turns(client).insert({ ...key, question: input.prompt, ...body });
  const saved = await op.select("turn_id,question").single();
  if (saved.error || saved.data?.question !== input.prompt) throw Error("Unable to save");
}

export async function workspace(client: Client, { firmId, matterId, threadId }: Scope & {threadId?:string|undefined}) {
  if (process.env["LEGALOS_AI_TEST_FIRM"] !== firmId) throw Error("Unavailable");
  async function check(phase: "read" | "return") {
    const audit = await client.rpc("record_matter_ai_access", {
      _firm: firmId,
      _matter: matterId,
      _versions: [],
      _phase: phase,
    });
    if (audit.error || !audit.data) throw Error("Unavailable");
  }
  await check("read");
  const where = { firm_id: firmId, matter_id: matterId };
  const now = new Date().toISOString();
  const [history, matter, tasks, events, docs, past] = await Promise.all([
    turns(client)
      .select("thread_id,turn_id,question,answer,sources,versions,created_at")
      .match(threadId ? {...where,thread_id:threadId}:where)
      .order("created_at", { ascending: false })
      .limit(101),
    client
      .from("matters")
      .select(
        "title,reference,status,court,practice_area,charges,bail_status,disclosure_status,opened_on",
      )
      .match({ firm_id: firmId, id: matterId })
      .single(),
    client
      .from("tasks")
      .select("title,due_at", { count: "exact" })
      .match({ ...where, completed: false })
      .order("due_at", { nullsFirst: false })
      .limit(10),
    client
      .from("matter_events")
      .select("title,starts_at,location,court")
      .match({ ...where, status: "scheduled" })
      .gte("starts_at", now)
      .order("starts_at")
      .limit(10),
    client
      .from("documents")
      .select("name,category,current_version_id", { count: "exact" })
      .match(where)
      .neq("status", "archived")
      .order("updated_at", { ascending: false })
      .limit(10),
    client
      .from("matter_events")
      .select("title,starts_at,status,outcome")
      .match(where)
      .lt("starts_at", now)
      .order("starts_at", { ascending: false })
      .limit(5),
  ]);
  if (history.error || matter.error || tasks.error || events.error || docs.error || past.error)
    throw Error("Unavailable");
  const rows = history.data.slice(0, 100).flatMap((r) => {
    const parsed = citations.safeParse(r.sources);
    if (
      !parsed.success ||
      !parsed.data.every((c) => r.versions.includes(c.version)) ||
      (r.answer && !parsed.data.length)
    )
      return [];
    return [
      {
        thread: r.thread_id,
        id: r.turn_id,
        at: r.created_at,
        question: r.question,
        answer: r.answer,
        sources: parsed.data,
      },
    ];
  });
  await check("return");
  return {
    rows,
    more: history.data.length > 100,
    brief: makeBrief(
      now,
      matter.data,
      tasks.data,
      tasks.count ?? tasks.data.length,
      events.data,
      docs.data,
      docs.count ?? docs.data.length,
      past.data,
    ),
  };
}

// Re-read through RLS on every request, including generation after review.
// A concurrent follow-up changes the evidence fingerprint and requires a new preview.
export async function priorQuestions(
  client: Client,
  input: Scope & { threadId: string; turnId: string; generate: boolean; prompt: string },
) {
  if (process.env["LEGALOS_AI_TEST_FIRM"] !== input.firmId) throw Error("Unavailable");
  const { data, error } = await turns(client)
    .select("turn_id,question")
    .match({ firm_id: input.firmId, matter_id: input.matterId, thread_id: input.threadId })
    .order("created_at", { ascending: false })
    .limit(4);
  if (error || !data) throw Error("Unavailable");
  if (input.generate && (data[0]?.turn_id !== input.turnId || data[0]?.question !== input.prompt))
    throw Error("Review again");
  return data
    .slice(input.generate ? 1 : 0)
    .slice(0, 3)
    .reverse()
    .map((r) => r.question);
}
