import { it, expect, vi } from "vitest";
import { capturePlan, restorePlan, decision } from "./cost-revisions";
import { listRevisions, recordRevision } from "./cost-revisions.functions";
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
const scope = {
  firmId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  currency: "AUD",
};
const phases = [{ name: "Advice", hours: "1.005", rate: "123.45" }];
const plan = capturePlan("500.01", "10", 1234, phases)!;
it("round trips integer hours and cents without currency conversion", () => {
  expect(plan.phases[0]).toEqual({ name: "Advice", millis: 1005, rate: 12345 });
  expect(restorePlan(plan)).toEqual({ budget: "500.01", extra: "10.00", phases });
});
it.each(["", "0", "0.0001", "1000001"])("rejects invalid hours %s", (hours) =>
  expect(capturePlan("500", "", 0, [{ ...phases[0]!, hours }])).toBeNull(),
);
const data = { ...scope, expected: 0, action: "submit", note: "Please review", plan };
it.each([
  { expected: -1 },
  { note: "  " },
  { action: "approved" },
  { plan: null },
  { currency: "BAD" },
  { plan: { ...plan, budget: 0 } },
])("rejects bad transition %o", (patch) =>
  expect(decision.safeParse({ ...data, ...patch }).success).toBe(false),
);
it("stops before reads if billing access is denied", async () => {
  const from = vi.fn();
  await expect(
    listRevisions({
      data: scope,
      context: { supabase: { from, rpc: () => ({ data: false }) } },
    } as never),
  ).rejects.toThrow("Billing access");
  expect(from).not.toHaveBeenCalled();
});
it("passes the expected revision and database-calculated plan inputs only", async () => {
  const rpc = vi.fn(() => ({ data: "ok" }));
  await recordRevision({ data, context: { supabase: { rpc } } } as never);
  expect(rpc).toHaveBeenCalledWith("record_cost_revision", {
    _firm: scope.firmId,
    _matter: scope.matterId,
    _client: scope.clientId,
    _currency: "AUD",
    _expected: 0,
    _action: "submit",
    _note: data.note,
    _plan: plan,
  });
});
