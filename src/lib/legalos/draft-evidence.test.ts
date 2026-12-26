import { it, expect, afterEach, vi } from "vitest";
import { refs, reviewed } from "./draft-evidence";
import { assist } from "./drafts.server";
import type { GraphPage } from "./ai/graph";
const edge: GraphPage["edges"][number] = {
  id: crypto.randomUUID(),
  version_id: crypto.randomUUID(),
  version_number: 1,
  name: "Private file",
  captured: "now",
  live: true,
  retired: null,
  ordinal: 1,
  page: 3,
  claim: { subject: null, predicate: "Witness", object: "Wrong", quote: "Witness: Wrong" },
  decisions: [
    {
      verdict: "corrected",
      correction: "Kelly Jones",
      revision: 2,
      reviewer: crypto.randomUUID(),
      decided: "now",
    },
  ],
};
const ref = reviewed(edge, 0)!.ref;
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function prepare(changeAt = 0) {
  const firmId = crypto.randomUUID();
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", firmId);
  vi.stubEnv("LEGALOS_HOSTED_INDEX", "1");
  vi.stubEnv("LEGALOS_AI_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "synthetic");
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "test");
  let count = 0;
  const rpc = vi.fn((name: string) => ({
    abortSignal: async () => ({
      data:
        name === "ai_graph"
          ? { canReview: false, edges: ++count === changeAt ? [] : [edge] }
          : "ok",
    }),
  }));
  const send = vi.fn(async () =>
    Response.json({
      choices: [
        { finish_reason: "stop", message: { content: JSON.stringify({ text: "Kelly Jones" }) } },
      ],
    }),
  );
  vi.stubGlobal("fetch", send);
  const run = (selection = "") =>
    assist(
      { rpc } as never,
      crypto.randomUUID(),
      {
        destination: "openai · test",
        instruction: "Name the witness",
        firmId,
        matterId: crypto.randomUUID(),
        before: "",
        selection,
        after: "",
        evidence: [ref],
      },
      new AbortController().signal,
    );
  return { run, send, rpc };
}
it.each(["", "Name"])(
  "uses only current reviewed values for generation and rewrite %s",
  async (selection) => {
    const { run, send, rpc } = prepare();
    expect(await run(selection)).toBe("Kelly Jones");
    expect(rpc).toHaveBeenCalledTimes(4);
    const sent = JSON.stringify(send.mock.calls);
    expect(sent).toContain("Kelly Jones");
    for (const value of ["Wrong", edge.name, edge.id, edge.version_id])
      expect(sent).not.toContain(value);
  },
);
it.each([1, 2])("blocks changed evidence at check %i", async (n) => {
  const { run, send } = prepare(n);
  await expect(run()).rejects.toThrow("Evidence changed");
  expect(send).toHaveBeenCalledTimes(n - 1);
});
it("excludes unverified, rejected and retired claims and forged values", () => {
  expect(reviewed({ ...edge, decisions: [] }, 0)).toBeNull();
  expect(reviewed({ ...edge, live: false }, 0)).toBeNull();
  expect(
    reviewed({ ...edge, decisions: [{ ...edge.decisions[0]!, verdict: "rejected" }] }, 0),
  ).toBeNull();
  expect(refs.safeParse([{ ...ref, fact: "false" }]).success).toBe(false);
  expect(refs.safeParse([ref, ref]).success).toBe(false);
});
