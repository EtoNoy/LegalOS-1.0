import { it, expect, vi } from "vitest";
import { review, proposals, plan, handover, workload } from "./practice-review";
import { loadPracticeReview } from "./practice-review.functions";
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
const now = "2026-04-04T14:00:00Z",
  zone = "Australia/Sydney";
const members = [
  { id: "a", name: "Alex" },
  { id: "b", name: "Bea" },
];
const matter = { id: "m", responsible_user_id: "a", title: "File", reference: "=formula" };
const item = { id: "1", matter_id: "m", title: "Review" };
const task = { ...item, due_at: "2026-04-04T13:00:00Z", assignee_id: null };
const event = { ...item, kind: "hearing", starts_at: now };
const request = { ...item, due_on: "2026-04-05", status: "part_received" };
function build() {
  return review(
    [matter, { ...matter, id: "other", responsible_user_id: "inactive" }],
    [
      task,
      { ...task, id: "2", assignee_id: "b", due_at: "2026-04-11T13:59:00Z" },
      { ...task, id: "3", assignee_id: "b", due_at: null },
    ],
    [
      event,
      { ...event, id: "2", starts_at: "2026-04-04T12:00:00Z" },
      { ...event, id: "3", starts_at: "2026-04-11T14:00:00Z" },
    ],
    [request],
    members,
    zone,
    now,
    7,
  );
}
it("uses civil dates across a 25-hour day and distinguishes a past event from overdue work", () => {
  const report = build();
  expect(report.through).toBe("2026-04-11");
  const board = report.boards[0]!;
  expect(board.id).toBe("m");
  expect(board.findings.map((f) => f.group)).toEqual([
    "Past due",
    "Check outcome",
    "Coverage",
    "Upcoming",
    "Upcoming",
    "Upcoming",
    "Planning",
  ]);
  expect(board.findings.find((f) => f.label.startsWith("Disclosure"))?.group).toBe("Upcoming");
  expect(report.boards[1]!.findings.map((f) => f.group)).toEqual(["Coverage", "Planning"]);
});
it("splits assignee work and responsibility without double-counting missing coverage", () => {
  const r = build();
  const loads = workload(r.boards, members, now, r.through, zone);
  expect(loads.find((m) => m.id === "none")).toMatchObject({ open: 1, late: 1, matters: 1 });
  expect(loads.find((m) => m.id === "a")).toMatchObject({ open: 0, matters: 1 });
  expect(loads.find((m) => m.id === "b")).toMatchObject({ open: 2, undated: 1, soon: 1 });
  expect(loads.find((m) => m.id === "b")!.dates.get("2026-04-11")).toBe(1);
});
it("keeps proposals distinct from existing open titles", () => {
  const b = build().boards[0]!;
  const titles = proposals(b);
  expect(titles).toHaveLength(3);
  expect(proposals({ ...b, work: [{ ...task, title: titles[0]!.toUpperCase() }] })).toHaveLength(2);
  expect(handover([b], zone, now)).toContain("'=formula");
});
it.each(
  [["Review"], ["new", " NEW "], [""], [], Array(51).fill("x")].map((titles) => ({ titles })),
)("rejects unsafe batch %#", ({ titles }) => {
  expect(() =>
    plan(build().boards[0]!, titles, "2026-04-10T12:00", zone, Date.parse(now)),
  ).toThrow();
});
it("validates internal review time and does not modify originals", () => {
  const b = build().boards[0]!;
  for (const due of ["2026-04-05T02:30", "2026-04-03T09:00", ""])
    expect(() => plan(b, ["New"], due, zone, Date.parse(now))).toThrow();
  expect(plan(b, [" New "], "2026-04-10T12:00", zone, Date.parse(now))).toEqual([
    { title: "New", dueAt: "2026-04-10T02:00:00.000Z" },
  ]);
  expect(b.work[0]).toEqual(task);
});
const data = { firmId: crypto.randomUUID(), days: 7, zone };
function fixture(deny = 0, count = 0) {
  let calls = 0;
  const rpc = vi.fn((fn: string) =>
    fn === "is_firm_member" ? { data: ++calls !== deny } : { data: [] },
  );
  const eq = vi.fn().mockReturnThis(),
    neq = vi.fn().mockReturnThis();
  const from = vi.fn(() => ({
    eq,
    neq,
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    limit: () => ({ data: [], count }),
  }));
  return {
    from,
    eq,
    neq,
    run: () => loadPracticeReview({ data, context: { supabase: { rpc, from } } } as never),
  };
}
it.each([1, 2])("rejects membership failure at check %i", async (step) => {
  const f = fixture(step);
  await expect(f.run()).rejects.toThrow("Membership");
  if (step === 1) expect(f.from).not.toHaveBeenCalled();
});
it("excludes closed files and enforces exact counts on every register", async () => {
  const f = fixture();
  await f.run();
  expect(
    f.eq.mock.calls.filter(([key, id]) => key === "firm_id" && id === data.firmId),
  ).toHaveLength(4);
  expect(f.neq).toHaveBeenCalledTimes(4);
  await expect(fixture(0, 1001).run()).rejects.toThrow("Complete practice");
});
