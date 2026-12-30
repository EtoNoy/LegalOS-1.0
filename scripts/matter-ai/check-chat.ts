// Real inference and search orchestration with synthetic Supabase transport.
// No network requests other than the explicitly selected loopback model.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/integrations/supabase/types";
import { configuredGateway } from "../../src/lib/legalos/ai/gateway.server";
import { priorQuestions, saveTurn, workspace } from "../../src/lib/legalos/ai/memory.server";
import { search } from "../../src/lib/legalos/ai/search.server";

if (configuredGateway()?.id !== "loopback" || process.env.LEGALOS_LOCAL_AI_TOKEN)
  throw Error("Requires the private chat worker");
const firmId = randomUUID(),
  matterId = randomUUID(),
  userId = randomUUID();
process.env.LEGALOS_AI_TEST_FIRM = firmId;
process.env.LEGALOS_HOSTED_INDEX = "1";
const docs = [
  "The interview with Casey was held in Parramatta on 12 May 2026.",
  "The unrelated inspection took place in Sydney on 18 June 2026.",
].map((body) => ({
  id: randomUUID(),
  version: randomUUID(),
  generation: randomUUID(),
  body,
  ordinal: 1,
  page_number: 1,
  version_number: 1,
}));
const daily = process.argv.includes("--daily");
const taskId = randomUUID();
if (daily) {
  assert.ok(configuredGateway()?.structured, "Enable structured findings first");
  docs.splice(1);
  docs[0]!.body = "The hearing notice lists Parramatta as the venue.";
}
const turns: Record<string, unknown>[] = [];
const phases: string[] = [];
const client = createClient<Database>("https://test.invalid", "synthetic", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: {
    fetch: async (url, options) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith("/matters"))
        return Response.json({ id: matterId, title: "Synthetic", status: "open" });
      if (daily && path.endsWith("/tasks"))
        return Response.json([
          { id: taskId, title: "Review the hearing notice before the conference.", due_at: null },
        ]);
      if (path.endsWith("/tasks") || path.endsWith("/matter_events")) return Response.json([]);
      if (path.endsWith("/matter_ai_turns")) {
        if (options?.method === "POST")
          turns.unshift({
            ...JSON.parse(String(options.body)),
            created_at: new Date().toISOString(),
          });
        else if (options?.method === "PATCH")
          Object.assign(turns[0]!, JSON.parse(String(options.body)));
        else return Response.json(turns);
        return Response.json(turns[0]);
      }
      if (path.endsWith("/documents"))
        return Response.json(
          docs.map((d) => ({
            id: d.id,
            name: "Synthetic file",
            current_version_id: d.version,
          })),
        );
      if (path.endsWith("/document_versions")) return Response.json([]);
      if (path.endsWith("/ai_coverage"))
        return Response.json({ ready: docs.length, total: docs.length, pending: 0, failed: 0 });
      if (path.endsWith("/matter-index")) return Response.json(docs);
      if (path.endsWith("/consume_matter_ai_generation_slot")) return Response.json(true);
      if (path.endsWith("/record_matter_ai_access")) {
        phases.push(JSON.parse(String(options?.body))._phase);
        return Response.json(randomUUID());
      }
      throw Error("Unexpected transport");
    },
  },
});
if (daily) {
  const { brief } = await import("../../src/lib/legalos/ai/daily.server");
  const scope = { firmId, matterId, zone: "Australia/Sydney" };
  const preview = await brief(client, userId, scope, AbortSignal.timeout(5000));
  assert.ok(preview.enabled);
  assert.equal(preview.answer, null);
  assert.equal(preview.sources.length, 2);
  const generated = await brief(
    client,
    userId,
    { ...scope, reviewed: preview.digest },
    AbortSignal.timeout(90000),
  );
  assert.match(generated.answer ?? "", /Parramatta/);
  assert.ok(phases.includes("gateway"));
  console.log("Verified a reviewed daily briefing through the real loopback gateway");
  process.exit(0);
}
const threadId = randomUUID();
for (const [prompt, expected] of [
  ["Where was Casey interviewed?", /Parramatta/i],
  ["On what date did that happen?", /12 May 2026|May 12,? 2026|2026-05-12/i],
] as const) {
  const scope = { firmId, matterId, prompt, threadId, turnId: randomUUID(), generate: false };
  const query = {
    firmId,
    matterId,
    prompt,
    previousQuestions: await priorQuestions(client, scope),
  };
  assert.equal(query.previousQuestions.length, turns.length);
  const preview = await search(
    client,
    userId,
    { ...query, generate: false },
    AbortSignal.timeout(5000),
  );
  assert.ok(preview.enabled && preview.useIndex);
  await saveTurn(client, scope, preview);
  const reviewed = { ...scope, generate: true };
  query.previousQuestions = await priorQuestions(client, reviewed);
  const response = await search(
    client,
    userId,
    { ...query, generate: true, reviewed: preview.evidenceId },
    AbortSignal.timeout(90000),
  );
  console.log(prompt, response.answer, response.cited);
  assert.match(response.answer ?? "", expected);
  assert.deepEqual(response.cited, ["S1"]);
  assert.deepEqual(phases.splice(0), ["read", "return", "read", "gateway", "return"]);
  await saveTurn(client, reviewed, response);
  const restored = await workspace(client, scope);
  assert.equal(restored.rows[0]?.answer, response.answer);
  assert.equal(restored.rows.length, turns.length);
  assert.match(restored.brief.summary, /2 active documents/);
  assert.deepEqual(phases.splice(0), ["read", "return"]);
}

// Use two complementary accounts, then a conflicting one. No live data.
docs[1]!.body =
  "The custody log records Casey arriving for interview at Parramatta on 12 May 2026.";
const issue = {
  firmId,
  matterId,
  prompt:
    "Compare both documents about Casey's interview. What do they support and what remains uncertain?",
};
const preview = await search(
  client,
  userId,
  { ...issue, generate: false },
  AbortSignal.timeout(5000),
);
assert.ok(preview.canAssess);
const assessed = await search(
  client,
  userId,
  { ...issue, generate: true, assessment: true, reviewed: preview.evidenceId },
  AbortSignal.timeout(90000),
);
assert.match(assessed.answer ?? "", /Parramatta|Casey/i);
assert.deepEqual(new Set(assessed.cited), new Set(["S1", "S2"]));
assert.ok(assessed.report?.includes(assessed.answer!));
console.log(assessed.answer);
docs[1]!.body = "The interview with Casey took place in Sydney on 12 May 2026.";
const disputed = await search(
  client,
  userId,
  { ...issue, generate: false },
  AbortSignal.timeout(5000),
);
assert.equal(disputed.canAssess, false);
assert.match(disputed.report ?? "", /Potential discrepancy/);
