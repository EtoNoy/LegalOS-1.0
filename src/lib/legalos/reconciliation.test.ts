import { it, expect } from "vitest";
import { compareAmount, reconcile, reportRequest } from "./reconciliation";
import { buildCrmCsv } from "./crm-utils";
const firmId = crypto.randomUUID();
const row = () => ({
  id: crypto.randomUUID(),
  method: "cash",
  paid_on: "2026-01-02",
  amount_cents: 101,
  invoices: { number: "=1+2", currency: "AUD", notes: "private" },
});
it("accepts 31 inclusive days and rejects reversed or invalid ranges", () => {
  const valid = (to: string) => reportRequest.safeParse({ firmId, from: "2026-01-01", to }).success;
  expect(valid("2026-01-31")).toBe(true);
  for (const end of ["2026-02-01", "2025-12-31", "2026-02-30"]) expect(valid(end)).toBe(false);
});
it("isolates methods and currencies and limits exported fields", () => {
  const result = reconcile(
    [
      row(),
      row(),
      { ...row(), method: null },
      { ...row(), invoices: { number: "INV", currency: "USD" } },
    ],
    4,
  );
  expect(result.groups.map((g) => [g.currency, g.method, g.cents])).toEqual([
    ["AUD", "cash", 202],
    ["AUD", "unspecified", 101],
    ["USD", "cash", 101],
  ]);
  const csv = buildCrmCsv([], result.records);
  expect(csv).toContain("'=1+2");
  expect(csv).not.toContain("private");
  expect(csv).toContain("1.01");
});
it("refuses duplicates, incomplete joins and missing counts", () => {
  const p = row();
  for (const rows of [[p, p], [{ ...p, invoices: null }], [{ ...p, amount_cents: 0 }]])
    expect(() => reconcile(rows, rows.length)).toThrow();
  for (const count of [null, 2, 1001]) expect(() => reconcile([p], count)).toThrow();
  expect(reconcile([], 0).groups).toEqual([]);
});
it("accepts exactly 1000 records and blocks overflows", () => {
  expect(reconcile(Array.from({ length: 1000 }, row), 1000).groups[0]?.cents).toBe(101000);
  expect(() => reconcile(Array.from({ length: 1001 }, row), 1001)).toThrow();
  expect(() => reconcile([{ ...row(), amount_cents: 9000000000000000 }, row()], 2)).toThrow();
});
it("distinguishes statement variance from invalid or absent input", () => {
  expect(["1.01", "1", "2", "1.011", ""].map((x) => compareAmount(x, 101))).toEqual([
    "Matches",
    "0.01 short",
    "0.99 over",
    "Check amount",
    "—",
  ]);
});
