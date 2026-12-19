import { it, expect, vi } from "vitest";
import { age, receivables, accountRows, reminder, sum } from "./receivables";
import { loadReceivables } from "./receivables.functions";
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
const today = "2024-03-01";
const client_id = crypto.randomUUID();
const row = {
  id: crypto.randomUUID(),
  client_id,
  clients: { name: "Example" },
  matter_id: null,
  matters: null,
  number: "INV-401",
  issued_on: "2024-01-01",
  due_on: "2024-02-29",
  status: "partially_paid",
  amount_cents: 10001,
  currency: "AUD",
  payments: [{ amount_cents: 2000 }, { amount_cents: 3000 }],
  counts: [{ count: 2 }],
  firms: { name: "Test firm" },
};
it.each([
  [0, 1],
  [1, 2],
  [30, 2],
  [31, 3],
  [60, 3],
  [61, 4],
  [90, 4],
  [91, 5],
])("classifies %i days late in bucket %i", (days, band) => {
  const due = new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
  expect(age(due, today)).toEqual({ days, band });
});
it("distinguishes undated and future payments from overdue", () => {
  expect(age(null, today)).toEqual({ days: null, band: 0 });
  expect(age("2024-03-02", today)).toEqual({ days: 0, band: 1 });
});
it("applies payments once, groups by client ID and currency and reminds only overdue invoices", () => {
  const rows = receivables(
    [
      row,
      ...[
        { number: "Current", due_on: today },
        { number: "Other", client_id: crypto.randomUUID() },
        { number: "Foreign", currency: "NZD" },
        { number: "Settled", amount_cents: 5000 },
      ].map((x) => ({ ...row, ...x, id: crypto.randomUUID() })),
    ],
    5,
    today,
  );
  expect(rows).toHaveLength(4);
  const account = accountRows(rows, client_id, "AUD");
  expect(account).toHaveLength(2);
  expect(sum(account.map((r) => r.balance))).toBe(10002);
  const draft = reminder(account, today);
  expect(draft).toContain("INV-401 · due 2024-02-29 · AUD 50.01");
  expect(draft).not.toMatch(/(Current|Other|Foreign|Settled) · due/);
  expect(() => reminder(rows, today)).toThrow();
  expect(reminder(account.slice(1), today)).toBe("");
});
it("resolves a matter-only client", () => {
  expect(
    receivables(
      [
        {
          ...row,
          client_id: null,
          clients: null,
          matter_id: crypto.randomUUID(),
          matters: { client_id, clients: row.clients, reference: "M1" },
        },
      ],
      1,
      today,
    )[0],
  ).toMatchObject({ clientId: client_id, reference: "M1" });
});
it.each([
  { counts: [{ count: 3 }] },
  { clients: null },
  { matter_id: crypto.randomUUID() },
  {
    matter_id: crypto.randomUUID(),
    matters: { client_id: crypto.randomUUID(), clients: row.clients, reference: "M1" },
  },
  { amount_cents: 100 },
  { status: "void" },
  { currency: "XXX" },
  { payments: [], counts: [{ count: 0 }] },
])("rejects incomplete or inconsistent invoices %o", (patch) =>
  expect(() => receivables([{ ...row, ...patch }], 1, today)).toThrow(),
);
it("rejects incomplete reports, repeats and unsafe totals", () => {
  expect(() => receivables([row], 2, today)).toThrow();
  expect(() => receivables([row, row], 2, today)).toThrow();
  expect(() => sum([Number.MAX_SAFE_INTEGER, 1])).toThrow();
});
const firmId = crypto.randomUUID();
function fixture(allowed = true, count = 1) {
  const eq = vi.fn().mockReturnThis(),
    not = vi.fn().mockReturnThis();
  const from = vi.fn(() => ({
    eq,
    not,
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: () => ({ data: [row], count }),
  }));
  const rpc = vi.fn(() => ({ data: allowed }));
  const run = () =>
    loadReceivables({ data: { firmId, today }, context: { supabase: { from, rpc } } } as never);
  return { eq, not, from, rpc, run };
}
it("rejects a denied role before reading invoices", async () => {
  const f = fixture(false);
  await expect(f.run()).rejects.toThrow("Billing access");
  expect(f.from).not.toHaveBeenCalled();
});
it("filters by firm and status and fails closed on truncation", async () => {
  const f = fixture();
  expect(await f.run()).toHaveLength(1);
  expect(f.rpc).toHaveBeenCalledWith("has_firm_role", {
    _firm: firmId,
    _roles: ["owner", "solicitor"],
  });
  expect(f.eq).toHaveBeenCalledWith("firm_id", firmId);
  expect(f.not).toHaveBeenCalledWith("status", "in", "(draft,paid,void)");
  await expect(fixture(true, 1001).run()).rejects.toThrow("Complete invoice");
});
