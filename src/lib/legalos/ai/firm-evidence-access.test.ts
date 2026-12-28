import { afterEach, expect, it, vi } from "vitest";
import { searchFirmEvidence } from "./search.functions";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware() {
      return this;
    },
    validator() {
      return this;
    },
    handler(fn: unknown) {
      return fn;
    },
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ signal: new AbortController().signal }),
  setResponseHeader: vi.fn(),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("../auth-attachment", () => ({ attachFirmSession: {} }));
afterEach(() => vi.unstubAllEnvs());

const firmId = crypto.randomUUID();
const hit = {
  id: crypto.randomUUID(),
  version: crypto.randomUUID(),
  matter_id: crypto.randomUUID(),
  name: "test",
  matter: "synthetic",
  version_number: 1,
  ordinal: 1,
  page_number: 1,
  body: "excerpt",
  is_ocr: false,
};
function setup() {
  vi.stubEnv("LEGALOS_HOSTED_INDEX", "1");
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", firmId);
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    in: vi
      .fn()
      .mockResolvedValue({
        data: [{ id: hit.id, current_version_id: hit.version, matter_id: hit.matter_id }],
      }),
  };
  const supabase = {
    functions: { invoke: vi.fn().mockResolvedValue({ data: [hit] }) },
    from: vi.fn(() => query),
    rpc: vi.fn().mockResolvedValue({ data: true }),
  };
  const invoke = () =>
    (searchFirmEvidence as unknown as (args: unknown) => Promise<unknown>)({
      data: { firmId, question: "excerpt" },
      context: { supabase },
    });
  return { invoke, query, supabase };
}
it("rechecks current documents and privileged membership after the index returns", async () => {
  const { invoke, query, supabase } = setup();
  expect(await invoke()).toEqual([hit]);
  expect(query.eq).toHaveBeenCalledWith("firm_id", firmId);
  expect(query.in).toHaveBeenCalledWith("id", [hit.id]);
  expect(supabase.rpc).toHaveBeenCalledWith("has_firm_role", {
    _firm: firmId,
    _roles: ["owner", "solicitor"],
  });
  expect(supabase.functions.invoke.mock.invocationCallOrder[0]).toBeLessThan(
    supabase.rpc.mock.invocationCallOrder[0]!,
  );
});
it("returns only excerpts whose document version and matter link remain current", async () => {
  const { invoke, query } = setup();
  const superseded = { ...hit, id: crypto.randomUUID(), version: crypto.randomUUID() };
  const moved = { ...hit, id: crypto.randomUUID(), matter_id: crypto.randomUUID() };
  query.in.mockResolvedValueOnce({
    data: [
      { id: hit.id, current_version_id: hit.version, matter_id: hit.matter_id },
      {
        id: superseded.id,
        current_version_id: crypto.randomUUID(),
        matter_id: superseded.matter_id,
      },
      { id: moved.id, current_version_id: moved.version, matter_id: crypto.randomUUID() },
    ],
  });
  const supabase = (await setup()).supabase;
  supabase.functions.invoke.mockResolvedValueOnce({ data: [hit, superseded, moved] });
  expect(await invoke()).toEqual([hit]);
});

it("fails closed on a role downgrade or read error and omits revoked results", async () => {
  const { invoke, query, supabase } = setup();
  supabase.rpc.mockResolvedValueOnce({ data: false });
  await expect(invoke()).rejects.toThrow("Index unavailable");
  query.in.mockResolvedValueOnce({ error: Error("private") });
  await expect(invoke()).rejects.toThrow("Index unavailable");
  query.in.mockResolvedValueOnce({ data: [] });
  expect(await invoke()).toEqual([]);
});
