import { afterEach, expect, it, vi } from "vitest";
import { brief } from "./daily.server";
const { retrieve, reserve } = vi.hoisted(() => ({ retrieve: vi.fn(), reserve: vi.fn() }));
vi.mock("./search.server", () => ({ search: retrieve }));
vi.mock("./generation-limit.server", () => ({ reserveGeneration: reserve }));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function setup() {
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", "firm");
  vi.stubEnv("LEGALOS_AI_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "fixture");
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "test");
  const task = { id: "private-id", title: "Check listing", due_at: null };
  const doc = {
    structured: true,
    enabled: true,
    model: "test",
    providerName: "openai",
    evidenceId: "proof",
    passages: [
      {
        content: "Listing notice supplied",
        source: {
          documentId: "document",
          documentVersionId: "version",
          documentName: "Private file",
        },
      },
    ],
  };
  retrieve.mockResolvedValue(doc);
  const denied = new Set<string>();
  const phases: string[] = [];
  const db = {
    rpc: (_: string, args: { _phase: string }) => ({
      abortSignal() {
        phases.push(args._phase);
        return { data: denied.has(args._phase) ? null : "ok" };
      },
    }),
    from: (table: string) => {
      const rows = {
        data: table === "tasks" ? [task] : [],
        select() {
          return this;
        },
        match() {
          return this;
        },
        order() {
          return this;
        },
        lt() {
          return this;
        },
        gte() {
          return this;
        },
        limit() {
          return this;
        },
        abortSignal() {
          return this;
        },
        single() {
          return { data: { title: "Private matter" } };
        },
      };
      return rows;
    },
  };
  const run = (reviewed?: string) =>
    brief(
      db as never,
      "actor",
      { firmId: "firm", matterId: "matter", zone: "UTC", reviewed },
      new AbortController().signal,
    );
  const findings = [
    { kind: "record", statement: "Check listing", sourceId: "S1", quote: "Check listing" },
    {
      kind: "check",
      statement: "Check the notice",
      sourceId: "S2",
      quote: "Listing notice supplied",
    },
  ];
  const send = vi.fn(
    async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ findings }) } }] }),
      ),
  );
  vi.stubGlobal("fetch", send);
  return { denied, task, run, doc, phases, findings, send };
}
it("previews locally then generates only from reviewed bodies through the structured gateway", async () => {
  const { run, send, phases } = setup();
  const first = await run();
  expect(send).not.toHaveBeenCalled();
  expect(first.enabled).toBe(true);
  const answer = await run(first.digest);
  expect(answer.answer).toContain("[S2]");
  expect(reserve).toHaveBeenCalledOnce();
  expect(phases).toEqual(["read", "return", "read", "gateway", "return"]);
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/Private matter|Private file|private-id/);
});
it("blocks changed task text and disabled generation", async () => {
  const { run, task, doc, send } = setup();
  const first = await run();
  task.title = "Changed";
  await expect(run(first.digest)).rejects.toThrow("Review required");
  doc.enabled = false;
  expect((await run()).enabled).toBe(false);
  expect(send).not.toHaveBeenCalled();
});
it("discards answers if a task changes during generation", async () => {
  const { run, task, send } = setup();
  const first = await run();
  const original = send.getMockImplementation()!;
  send.mockImplementationOnce(() => {
    task.title = "Changed";
    return original();
  });
  await expect(run(first.digest)).rejects.toThrow("Records changed");
});
it("requires citations across both record types", async () => {
  const { run, findings } = setup();
  const first = await run();
  findings.pop();
  await expect(run(first.digest)).rejects.toThrow("Insufficient references");
});
it("refuses a fabricated document quotation", async () => {
  const { run, findings } = setup();
  const first = await run();
  findings[1]!.quote = "Unsupported claim";
  await expect(run(first.digest)).rejects.toThrow("Unmatched quotation");
});
it.each(["read", "gateway", "return"])("fails closed on revoked %s access", async (phase) => {
  const { denied, run, send } = setup();
  const preview = await run();
  denied.add(phase);
  await expect(run(preview.digest)).rejects.toThrow("Access denied");
  expect(send).toHaveBeenCalledTimes(phase === "return" ? 1 : 0);
});
it("never falls back to another provider when the reviewed gateway is disabled", async () => {
  const { run, send } = setup();
  const first = await run();
  vi.stubEnv("OPENAI_API_KEY", "");
  await expect(run(first.digest)).rejects.toThrow("Review required");
  expect(send).not.toHaveBeenCalled();
});
it("fails before any provider request on generation quota denial", async () => {
  const { run, send } = setup();
  const first = await run();
  reserve.mockRejectedValueOnce(Error("Rate limited"));
  await expect(run(first.digest)).rejects.toThrow("Rate limited");
  expect(send).not.toHaveBeenCalled();
});
it("brings a low-ranked conflicting register into the briefing and renumbers both citations", async () => {
  const { run, doc } = setup();
  retrieve.mockResolvedValue({
    ...doc,
    enabled: false,
    passages: Array.from({ length: 6 }, (_, i) => ({
      content: i === 5 ? "Register" : "Account",
      source: { ...doc.passages[0]!.source, sourceId: "S" + (i + 1) },
    })),
    comparisons: [
      {
        kind: "interview times",
        label: "12 May",
        conflict: true,
        entries: [
          { sourceId: "S1", value: "09:00" },
          { sourceId: "S6", value: "09:45" },
        ],
      },
    ],
  });
  const result = await run();
  expect(result.flags[0]?.refs).toEqual(["S2", "S3"]);
  expect(result.sources[2]?.content).toBe("Register");
  expect(result.enabled).toBe(false);
});
