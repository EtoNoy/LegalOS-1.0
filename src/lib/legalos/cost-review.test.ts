import { it, expect, vi } from "vitest";
import { history, forecast, costCsv, compareCharges, type Charge } from "./cost-review";
import { loadCosts } from "./cost-review.functions";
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
const row: Charge = {
  id: crypto.randomUUID(),
  number: "INV1",
  currency: "AUD",
  status: "paid",
  issued_on: "2026-01-02",
  amount_cents: 11000,
  subtotal_cents: 10000,
  tax_cents: 1000,
  invoice_items: [{ description: "Advice", line_total_cents: 10000, position: 0 }],
  time_invoice_links: [],
};
const draft: Charge = {
  ...row,
  id: crypto.randomUUID(),
  status: "draft",
  number: "INV2",
  time_invoice_links: [{ position: 0 }],
};
it("accounts for issued, paid, saved drafts, proposed and forecast costs separately", () => {
  const model = forecast([row, draft], 5000, "300", "30")!;
  expect(model).toEqual({
    issued: 11000,
    drafts: 11000,
    extra: 3000,
    total: 30000,
    limit: 30000,
    status: "At estimate",
    remaining: 0,
  });
  const csv = costCsv("=case", "AUD", [row, draft], 5000, model);
  expect(csv).toContain("'=case");
  expect(csv).not.toContain("Advice");
  expect(csv).toContain("300.00");
});
it.each([
  [7999, "Below estimate"],
  [8000, "Near estimate"],
  [10000, "At estimate"],
  [10001, "Above estimate"],
] as const)("handles threshold %i exactly", (n, status) =>
  expect(forecast([], n, "100", "")?.status).toBe(status),
);
it("rejects overflow, nonpositive estimates and invalid costs", () => {
  expect(forecast([row], Number.MAX_SAFE_INTEGER, "", "")).toBeNull();
  expect(forecast([], 1, "0", "")).toBeNull();
  expect(forecast([], 1, "100", "-1")).toBeNull();
});
it("allows legacy totals, detects incomplete registers, incorrect totals and broken links", () => {
  expect(history([{ ...row, invoice_items: [] }], 1)).toHaveLength(1);
  expect(() => history([row], 2)).toThrow();
  expect(() => history([row, row], 2)).toThrow();
  for (const changes of [
    { amount_cents: 1 },
    { time_invoice_links: [{ position: 2 }] },
    { status: "void" },
    { currency: "ABC" },
  ])
    expect(() => history([{ ...row, ...changes }], 1)).toThrow();
});
it("compares normalised wording and ISO dates without treating price alone as evidence", () => {
  const proposal = {
    id: "a",
    date: "2026-01-01",
    description: "  ADVICE ",
    wording: "Services",
    amount: 10000,
  };
  const comparison = compareCharges(
    [row, draft],
    [proposal, { ...proposal, description: "Different" }],
  );
  expect(comparison[0]?.matches.map((m) => m.linked)).toEqual([false, true]);
  expect(comparison[1]?.matches).toEqual([]);
  const dated = {
    ...row,
    invoice_items: [{ description: "Services 2026-01-01", line_total_cents: 10000, position: 0 }],
  };
  expect(compareCharges([dated], [proposal])[0]?.matches[0]?.reasons).toEqual([
    "Work date in line",
    "Same fee",
  ]);
});
const data = {
  firmId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
};
function fixture(deny = "") {
  let n = 0;
  const rpc = vi.fn((name: string) => ({
    data: name !== deny && !(deny === "revoked" && ++n > 2),
  }));
  const eq = vi.fn().mockReturnThis(),
    neq = vi.fn().mockReturnThis();
  const from = vi.fn(() => ({
    eq,
    neq,
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    single: () => ({ data: deny === "matter" ? null : { title: "Example" } }),
    limit: () => ({ data: [row], count: 1 }),
  }));
  return {
    eq,
    neq,
    from,
    run: () => loadCosts({ data, context: { supabase: { rpc, from } } } as never),
  };
}
it.each(["has_firm_role", "can_access_matter", "matter", "revoked"])(
  "blocks failed check %s",
  async (reason) => {
    const f = fixture(reason);
    await expect(f.run()).rejects.toThrow("Billing scope");
    if (reason !== "revoked") expect(f.from).toHaveBeenCalledTimes(1);
  },
);
it("checks the client relationship and excludes void invoices", async () => {
  const f = fixture();
  expect((await f.run()).rows).toHaveLength(1);
  expect(f.eq).toHaveBeenCalledWith("firm_id", data.firmId);
  expect(f.eq).toHaveBeenCalledWith("client_id", data.clientId);
  expect(f.eq).toHaveBeenCalledWith("matter_id", data.matterId);
  expect(f.neq).toHaveBeenCalledWith("status", "void");
});
it("prices each phase separately with half-cent rounding and exports a breakdown", () => {
  const phases = [
    { name: "Advice", hours: "0.1", rate: "123.45" },
    { name: "Hearing", hours: "2", rate: "200" },
  ];
  const model = forecast([], 0, "500", "20", phases)!;
  expect(model.total).toBe(43235);
  expect(model.remaining).toBe(6765);
  expect(costCsv("Case", "AUD", [], 0, model, phases)).toContain("Planned work · Advice");
  expect(forecast([], 0, "500", "", [{ name: "", hours: "1", rate: "2" }])).toBeNull();
});
