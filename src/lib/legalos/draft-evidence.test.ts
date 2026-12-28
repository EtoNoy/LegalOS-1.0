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
function prepare(changeAt = 0, allowed = true) {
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
        name === "consume_matter_ai_generation_slot"
          ? allowed
          : name === "ai_graph"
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
  const run = (selection = "", review = false) =>
    assist(
      { rpc } as never,
      crypto.randomUUID(),
      {
        destination: "openai · test",
        ...(review ? { review: true as const } : {}),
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
    expect(rpc).toHaveBeenCalledTimes(5);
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
it.each(["The witness", "Forged quote"])(
  "checks structured review excerpts against the supplied passage · %s",
  async (quote) => {
    const { run, send, rpc } = prepare();
    const payload = {
      findings: [
        { kind: "Missing support", quote, concern: "Verify identity.", check: "Read statement." },
      ],
    };
    send.mockResolvedValueOnce(
      Response.json({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify(payload) } }],
      }),
    );
    const result = run("The witness attended.", true);
    if (quote === "Forged quote") await expect(result).rejects.toThrow();
    else {
      expect(JSON.parse(await result)).toEqual(payload);
      expect(rpc).toHaveBeenCalledTimes(5);
    }
    const body = JSON.stringify(send.mock.calls);
    expect(body).toContain("Kelly Jones");
    expect(body).toContain("Never rewrite");
    expect(body).not.toContain(edge.name);
  },
);
it("preserves distinct review revisions, deduplicates links and fails closed on moved evidence", async () => {
  const { checkSources, mergeSources } = await import("./draft-review");
  const list = mergeSources(
    [ref],
    [ref, { ...ref, revision: 1 }, { ...ref, id: crypto.randomUUID() }],
  );
  const load = vi.fn(async () => ({ canReview: false, edges: [edge] }));
  const result = await checkSources(list, load);
  expect(result.map((v) => v.current?.fact ?? null)).toEqual(["Witness · Kelly Jones", null, null]);
  expect(load).toHaveBeenCalledTimes(1);
});

it("does not send a draft when the distributed quota is exhausted", async () => {
  const { run, send } = prepare(0, false);
  await expect(run()).rejects.toThrow("Rate limited");
  expect(send).not.toHaveBeenCalled();
});
