import { it, expect, vi } from "vitest";
import { period, ordered, moment, boundaries, chronologyCsv } from "./chronology";
import { loadChronology } from "./chronology.functions";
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
const zone = "Australia/Sydney";
const data = {
  firmId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  zone,
  from: "2025-04-06",
  to: "2025-04-06",
};
it.each([
  ["2025-04-06", 25],
  ["2025-10-05", 23],
] as const)("includes every instant on %s", (day, hours) => {
  const { start, end } = boundaries(day, day, zone);
  expect(Date.parse(end) - Date.parse(start)).toBe(hours * 3600000);
});
it("retains civil dates and sorts repeated hours by instant", () => {
  const early = moment(zone, "b", "Calendar", "2025-04-05T15:45:00Z", "First", "");
  const late = moment(zone, "a", "Calendar", "2025-04-05T16:15:00Z", "Second", "");
  const day = moment(zone, "c", "Evidence", "2025-04-06", "Date only", "");
  expect(early.time).toBe("02:45 +11:00");
  expect(late.time).toBe("02:15 +10:00");
  expect(ordered([late, early, day])).toEqual([day, early, late]);
});
it("escapes spreadsheet formulae and quotes", () => {
  const csv = chronologyCsv(
    [moment(zone, "a", "File note", data.from, "=SUM(2,3)", 'A "quote"')],
    zone,
    "@case",
  );
  expect(csv).toContain("'=SUM(2,3)");
  expect(csv).toContain("'@case");
  expect(csv).toContain('""quote""');
});
it.each([{ from: "2025-04-07" }, { zone: "No/Place" }, { matterId: "" }, { to: "2025-02-29" }])(
  "rejects invalid scope %o",
  (patch) => expect(period.safeParse({ ...data, ...patch }).success).toBe(false),
);
function fixture(deny = 0, truncated = false) {
  const match = vi.fn().mockReturnThis(),
    eq = vi.fn().mockReturnThis(),
    gte = vi.fn().mockReturnThis(),
    lt = vi.fn().mockReturnThis();
  const from = vi.fn((table: string) => ({
    select: vi.fn().mockReturnThis(),
    eq,
    gte,
    lt,
    lte: vi.fn().mockReturnThis(),
    match,
    single: () => ({ data: { title: "Case" } }),
    limit: () => {
      const rows =
        table === "communications"
          ? [
              {
                id: "a",
                subject: "Meeting",
                body: "Secret",
                occurred_at: "2025-04-06T00:00:00Z",
                channel: "internal_note",
                direction: "internal",
              },
            ]
          : [];
      return { count: truncated ? 501 : rows.length, data: rows };
    },
  }));
  let round = 0;
  const rpc = vi.fn(() => ({ data: ++round !== deny }));
  const run = () => loadChronology({ data, context: { supabase: { rpc, from } } } as never);
  return { run, match, eq, gte, lt, from, rpc };
}
it("scopes each stream, checks access twice and excludes bodies", async () => {
  const f = fixture();
  const report = await f.run();
  expect(f.rpc).toHaveBeenCalledTimes(2);
  expect(f.match).toHaveBeenCalledTimes(10);
  for (const args of f.match.mock.calls)
    expect(args[0]).toEqual({ firm_id: data.firmId, matter_id: data.matterId });
  expect(f.eq).toHaveBeenCalledWith("client_id", data.clientId);
  expect(f.gte).toHaveBeenCalledWith("requested_on", data.from);
  expect(f.lt).toHaveBeenCalledWith("occurred_at", "2025-04-06T14:00:00Z");
  expect(report.rows[0]).toMatchObject({ kind: "File note", title: "Meeting" });
  expect(JSON.stringify(report)).not.toContain("Secret");
});
it.each([1, 2])("blocks access failure on check %i", async (n) => {
  const f = fixture(n);
  await expect(f.run()).rejects.toThrow("Matter unavailable");
  if (n === 1) expect(f.from).toHaveBeenCalledTimes(1);
});
it("never returns partial history", async () => {
  await expect(fixture(0, true).run()).rejects.toThrow("Narrow");
});
