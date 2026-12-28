import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { it, expect, vi, afterEach } from "vitest";
import { priorQuestions, workspace, saveTurn } from "./memory.server";
import { makeBrief } from "./brief";
const input = {
  firmId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  turnId: crypto.randomUUID(),
  threadId: crypto.randomUUID(),
  generate: false,
  prompt: "Where?",
};
const matter = {
  title: "Case",
  court: null,
  opened_on: null,
  charges: null,
  reference: "AB-1",
  practice_area: null,
  status: "in_progress",
  bail_status: "unknown",
  disclosure_status: "pending",
};
const now = "2026-04-12T01:00:00Z";
const version = crypto.randomUUID();
afterEach(() => vi.unstubAllEnvs());
function fixture(revoke = false) {
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", input.firmId);
  const requests: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const path = new URL(String(url));
    const table = path.pathname.split("/").pop();
    requests.push(path.href);
    if (table === "record_matter_ai_access")
      return Response.json(
        revoke && JSON.parse(String(init?.body))._phase === "return" ? null : "receipt",
      );
    if (table === "matters") return Response.json(matter);
    if (table === "tasks")
      return Response.json([{ title: "Call", due_at: "2020-01-01T00:00:00Z" }], {
        headers: { "content-range": "0-0/14" },
      });
    if (table === "matter_ai_turns") {
      expect(path.searchParams.has("question")).toBe(false);
      if (init?.method === "POST" || init?.method === "PATCH") {
        const record = JSON.parse(String(init.body));
        expect(record.versions).toEqual([version]);
        expect(record).not.toHaveProperty("actor_id");
        if (init.method === "PATCH")
          expect(record.sources).toEqual([{ label: "S1 · Paper", version }]);
        return Response.json({ question: input.prompt, turn_id: input.turnId });
      }
      expect(path.searchParams.get("matter_id")).toBe("eq." + input.matterId);
      expect(path.searchParams.get("firm_id")).toBe("eq." + input.firmId);
      return Response.json(
        ["Where?", "third", "second", "first"].map((question, i) => ({
          question,
          turn_id: i ? String(i) : input.turnId,
          thread_id: input.threadId,
          created_at: now,
          answer: "answer",
          sources: [{ version, label: "Paper" }],
          versions: i ? [] : [version],
        })),
      );
    }
    return Response.json([]);
  };
  return {
    client: createClient<Database>("https://test.invalid", "public", {
      global: { fetch: fetcher },
    }),
    requests,
  };
}
it("uses only authorized prior questions, skipping the preview during generation", async () => {
  const { client } = fixture();
  expect(await priorQuestions(client, input)).toEqual(["second", "third", "Where?"]);
  expect(await priorQuestions(client, { ...input, generate: true })).toEqual([
    "first",
    "second",
    "third",
  ]);
  await expect(
    priorQuestions(client, { ...input, generate: true, prompt: "Changed" }),
  ).rejects.toThrow("Review");
});
it("inserts the preview and updates its answer without sending questions in URLs", async () => {
  const { client, requests } = fixture();
  const response = {
    passages: [{ source: { documentVersionId: version, sourceId: "S1", documentName: "Paper" } }],
    cited: [],
    answer: null,
  } as unknown as Parameters<typeof saveTurn>[2];
  await saveTurn(client, input, response);
  await saveTurn(
    client,
    { ...input, generate: true },
    { ...response, cited: ["S1"], answer: "Sydney" },
  );
  expect(requests).toHaveLength(2);
});
it("drops inconsistent saved citations and uses exact totals and overdue tasks", async () => {
  const { client } = fixture();
  const result = await workspace(client, input);
  expect(result.rows).toHaveLength(1);
  expect(result.brief.summary).toContain("14 open tasks");
  expect(result.brief.report).toContain("Overdue");
  expect(result.brief.report).toContain("AB-1");
  expect(result.brief.report).not.toContain("Where?");
});
it("fails closed on revoked access and an unapproved firm", async () => {
  const { client } = fixture(true);
  await expect(workspace(client, input)).rejects.toThrow("Unavailable");
  await expect(workspace(client, { ...input, firmId: "other" })).rejects.toThrow("Unavailable");
});
it("reports future dates, register-only records and recent outcomes with Sydney dates", () => {
  const result = makeBrief(
    now,
    matter,
    [],
    0,
    [{ title: "Hearing", starts_at: "2026-04-12T20:00:00Z", court: "Local", location: null }],
    [{ name: "File", current_version_id: null, category: null }],
    1,
    [{ title: "Mention", starts_at: now, outcome: "Adjourned", status: "completed" }],
  );
  expect(result.summary).toMatch(/Hearing.*13 Apr 2026/);
  expect(result.report).toContain("Adjourned");
  expect(result.report).toContain("Register only");
  expect(result.summary).not.toContain("Overdue");
});
