import { it, expect, vi } from "vitest";
import { getMatterEvidence } from "./evidence.functions";
import { findRegisterDocuments } from "./register-documents.functions";
import { evidenceFilter, registerTerm } from "./register-search";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware() {
      return this;
    },
    validator(parse: (data: unknown) => unknown) {
      return {
        handler: (handler: (args: unknown) => unknown) => (args: { data: unknown }) =>
          handler({ ...args, data: parse(args.data) }),
      };
    },
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./auth-attachment", () => ({ attachFirmSession: {} }));
vi.mock("@/lib/legalos/auth-attachment", () => ({ attachFirmSession: {} }));
const data = {
  firmId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  offset: 100,
  search: "Cable (1), .*",
};
function fixture(allowed = true) {
  const eq = vi.fn().mockReturnThis(),
    or = vi.fn().mockReturnThis(),
    filter = vi.fn().mockReturnThis(),
    range = vi.fn(() => ({ data: [], count: 102 }));
  const from = vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    eq,
    filter,
    or,
    range,
    limit: () => ({ count: 62, data: [] }),
    single: () => ({ data: { id: data.matterId } }),
  }));
  const context = { supabase: { from, rpc: () => ({ data: allowed }) } };
  return {
    eq,
    or,
    filter,
    range,
    from,
    documents: () => findRegisterDocuments({ data, context } as never),
    evidence: () =>
      getMatterEvidence({ data: { ...data, evidenceType: "video" }, context } as never),
  };
}
it("quotes search punctuation as a single literal per field", () => {
  const term = 'a",id.eq.x)\\.*';
  expect(evidenceFilter(term)).toBe(
    ["title", "exhibit_reference", "source_name", "source_reference", "description"]
      .map((k) => k + ".imatch." + JSON.stringify("***=" + term))
      .join(","),
  );
  expect(registerTerm.safeParse("x".repeat(101)).success).toBe(false);
  expect(registerTerm.safeParse("a\nb").success).toBe(false);
});
it("requests the right register page and a matter-wide handling count", async () => {
  const f = fixture();
  expect(await f.evidence()).toMatchObject({ itemCount: 102, eventCount: 62 });
  expect(f.eq).toHaveBeenCalledWith("evidence_type", "video");
  expect(f.or).toHaveBeenCalledExactlyOnceWith(evidenceFilter(data.search));
  expect(f.range).toHaveBeenCalledWith(100, 199);
});
it("requires matter access for both registers and documents", async () => {
  const f = fixture(false);
  await expect(f.evidence()).rejects.toThrow();
  await expect(f.documents()).rejects.toThrow();
  expect(f.from.mock.calls).toEqual([["matters"]]);
});
it("restricts document queries to this firm and matter", async () => {
  const f = fixture();
  await f.documents();
  expect(f.eq).toHaveBeenCalledWith("firm_id", data.firmId);
  expect(f.eq).toHaveBeenCalledWith("matter_id", data.matterId);
  expect(f.filter).toHaveBeenCalledWith("name", "imatch", "***=" + data.search);
  expect(f.range).toHaveBeenCalledWith(100, 119);
});
