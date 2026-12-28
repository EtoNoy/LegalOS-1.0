import { afterEach, expect, it, vi } from "vitest";
import { draftBody, assistInput } from "./drafts";
import { assist } from "./drafts.server";
const firmId = crypto.randomUUID(),
  matterId = crypto.randomUUID();
const input = {
  firmId,
  matterId,
  instruction: "Draft",
  selection: "",
  before: "",
  after: "",
  destination: "openai · test",
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function fixture(finish = "stop", allow = true) {
  vi.stubEnv("LEGALOS_AI_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "synthetic");
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "test");
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", firmId);
  const fetcher = vi.fn(async () =>
    Response.json({
      choices: [
        { finish_reason: finish, message: { content: JSON.stringify({ text: "Draft text" }) } },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  const abortSignal = vi
    .fn()
    .mockResolvedValueOnce({ data: "ok" })
    .mockResolvedValue({ data: allow ? "ok" : null });
  const rpc = vi.fn((name: string) => ({
    abortSignal:
      name === "consume_matter_ai_generation_slot" ? async () => ({ data: true }) : abortSignal,
  }));
  const run = (q = input) =>
    assist({ rpc } as never, crypto.randomUUID(), q, new AbortController().signal);
  return { rpc, fetcher, run };
}
it("checks access twice and sends no matter identifier", async () => {
  const { rpc, fetcher, run } = fixture();
  expect(await run()).toBe("Draft text");
  expect(rpc.mock.calls.map(([name]) => name)).toEqual([
    "consume_matter_ai_generation_slot",
    "record_matter_ai_access",
    "record_matter_ai_access",
  ]);
  expect(JSON.stringify(fetcher.mock.calls)).not.toContain(matterId);
  expect(JSON.stringify(fetcher.mock.calls)).toContain("store");
});
it("refuses provider changes before sending", async () => {
  const { fetcher, run } = fixture();
  await expect(run({ ...input, destination: "other" })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
it("drops suggestions after revocation", async () => {
  await expect(fixture("stop", false).run()).rejects.toThrow();
});
it("rejects incomplete model output", async () => {
  await expect(fixture("length").run()).rejects.toThrow();
});
it("rejects arbitrary rich content and stray context", () => {
  expect(
    draftBody.safeParse({
      type: "doc",
      content: [{ type: "image", attrs: { src: "https://test.invalid" } }],
    }).success,
  ).toBe(false);
  expect(assistInput.safeParse({ ...input, before: "hidden" }).success).toBe(false);
});
it("rejects a rewrite dropping a deadline", async () => {
  await expect(fixture().run({ ...input, selection: "Respond by 12 May 2026" })).rejects.toThrow(
    "Rewrite changed",
  );
});
it("rejects a rewrite duplicating surrounding text", async () => {
  await expect(fixture().run({ ...input, before: "Draft", selection: "word" })).rejects.toThrow(
    "Rewrite changed",
  );
});
