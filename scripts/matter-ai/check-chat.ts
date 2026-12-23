// Real inference and search orchestration with synthetic Supabase transport.
// No network requests other than the explicitly selected loopback model.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/integrations/supabase/types";
import { configuredGateway } from "../../src/lib/legalos/ai/gateway.server";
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
const phases: string[] = [];
const client = createClient<Database>("https://test.invalid", "synthetic", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: {
    fetch: async (url, options) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith("/matters")) return Response.json({ id: matterId });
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
        return Response.json({ ready: 2, total: 2, pending: 0, failed: 0 });
      if (path.endsWith("/matter-index")) return Response.json(docs);
      if (path.endsWith("/record_matter_ai_access")) {
        phases.push(JSON.parse(String(options?.body))._phase);
        return Response.json(randomUUID());
      }
      throw Error("Unexpected transport");
    },
  },
});
const previousQuestions: string[] = [];
for (const [prompt, expected] of [
  ["Where was Casey interviewed?", /Parramatta/i],
  ["On what date did that happen?", /12 May 2026|May 12,? 2026|2026-05-12/i],
] as const) {
  const query = { firmId, matterId, prompt, previousQuestions };
  const preview = await search(
    client,
    userId,
    { ...query, generate: false },
    AbortSignal.timeout(5000),
  );
  assert.ok(preview.enabled && preview.useIndex);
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
  previousQuestions.push(prompt);
}
