import { reconcileTime } from "./time-billing";
import { expect, it } from "vitest";
import { audit, price, estimate, draftRequest, type Work } from "./time-billing";
const row: Work = {
  id: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  matter: "Case",
  clientId: crypto.randomUUID(),
  client: "Example",
  userId: "a",
  author: "A",
  minutes: 6,
  description: "Review file",
  date: "2026-01-01",
  updated: "2026-01-02T12:00:00+00:00",
  link: null,
};
it("prices minutes without converting through rounded decimal hours", () => {
  expect(price(6, "123.45")).toBe(1235);
  expect(price(1, "100")).toBe(167);
  expect(
    estimate(
      [
        { minutes: 6, rate: "123.45" },
        { minutes: 6, rate: "123.45" },
      ],
      10,
    ),
  ).toEqual({ subtotal: 2470, tax: 247, total: 2717 });
});
it.each(["", "0", "-1", "10.001", "1e3", "1000000.01"])("rejects invalid rate %s", (value) =>
  expect(price(6, value)).toBeNaN(),
);
it("checks duplicate signatures across linked and unlinked records and highlights revised logs", () => {
  const entries = audit([
    row,
    {
      ...row,
      id: "other",
      description: "REVIEW  file ",
      link: {
        number: "INV",
        status: "draft",
        currency: "AUD",
        minutes: 5,
        rate: 1200,
        updated: "old",
      },
    },
    { ...row, userId: "b" },
    { ...row, matterId: "other" },
  ]);
  expect(entries.map((r) => r.duplicate)).toEqual([true, true, false, false]);
  expect(entries.map((r) => r.changed)).toEqual([false, true, false, false]);
});
it("rejects repeated ids and submitted totals", () => {
  const line = { id: row.id, updated: row.updated, description: "Advice", rate: 10000 };
  const request = {
    firmId: crypto.randomUUID(),
    clientId: row.clientId,
    matterId: row.matterId,
    issued: row.date,
    currency: "AUD",
    tax: 10,
    notes: "",
    lines: [line],
  };
  expect(draftRequest.safeParse(request).success).toBe(true);
  expect(draftRequest.safeParse({ ...request, lines: [line, line] }).success).toBe(false);
  expect(draftRequest.safeParse({ ...request, lines: [{ ...line, minutes: 100 }] }).success).toBe(
    false,
  );
});
it("retains original fees when a log changes, moves or disappears", () => {
  const link = {
    position: 0,
    time_id: "a",
    matter_id: "m",
    source_updated_at: "1",
    minutes: 6,
    hourly_cents: 12345,
  };
  const log = {
    id: "a",
    matter_id: "m",
    updated_at: "1",
    duration_minutes: 6,
    billable: true,
    work_date: "2026-01-01",
  };
  const check = (patch: Partial<typeof log>) => reconcileTime([link], [{ ...log, ...patch }])[0];
  expect(check({})).toMatchObject({ status: "Matches work log", amount: 1235 });
  expect(check({ duration_minutes: 55 })).toMatchObject({
    status: "Source changed",
    amount: 1235,
    currentMinutes: 55,
  });
  expect(check({ billable: false })?.status).toBe("Now non-billable");
  expect(check({ matter_id: "another" })).toMatchObject({
    status: "Source unavailable",
    date: null,
  });
  expect(reconcileTime([link], [])[0]?.status).toBe("Source unavailable");
});
