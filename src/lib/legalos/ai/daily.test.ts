import { expect, it } from "vitest";
import { reviewSteps, reconcileDay, sharedDates, dailyChoices } from "./daily";
const now = new Date("2027-01-01T13:01Z");
const task = { id: "t", title: "Check", due_at: "2027-01-01T14:30Z" };
const event = {
  id: "e",
  title: "Conference",
  starts_at: "2027-01-01T14:00Z",
  ends_at: "2027-01-01T15:00Z",
};
it("uses local calendar dates and stable citations for overlapping records", () => {
  const { flags, records } = reconcileDay(
    [task],
    [event, { ...event, id: "other", starts_at: task.due_at }],
    "Australia/Sydney",
    now,
    true,
  );
  expect(records[0]?.content).toMatch(/^Due today/);
  expect(flags.find((f) => f.text.includes("overlap"))?.refs).toEqual(["S2", "S3"]);
  expect(flags.find((f) => f.text.includes("during"))?.refs).toEqual(["S1", "S2"]);
  expect(sharedDates(records, ["1 January 2027", "2 Jan 2027"]).map((f) => f.refs)).toEqual([
    ["S1", "S5"],
    ["S2", "S5"],
    ["S3", "S5"],
  ]);
});
it("avoids matching titles, ambiguous numeric dates and unsupported gaps", () => {
  const { flags, records } = reconcileDay(
    [{ ...task, due_at: null, title: "2 Jan 2027" }],
    [event],
    "UTC",
    now,
    false,
  );
  expect(flags).toEqual([]);
  expect(sharedDates(records, ["2 Jan 2027", "01/01/2027"])).toEqual([]);
  expect(sharedDates(records, ["2027-01-01"])).toHaveLength(1);
});
it("keeps similarly titled matters separate and ignores unfiled tasks", () => {
  const row = { matter_id: "a", matter_title: "Same", matter_reference: null };
  const items = dailyChoices({
    tasks: [row, { ...row, matter_id: null }],
    pastCourtDates: [row],
    mattersWithoutNextAction: [{ id: "b", title: "Same", reference: null }],
  });
  expect(items.map((i) => i.id)).toEqual(["a", "b"]);
  expect(items[0]?.reasons).toContain("open task");
});
it("checks exact references for amendments without treating a date or near match as a replacement", () => {
  const flags = sharedDates(
    [{ kind: "Task", target: "a", content: "Review ORD-234" }],
    ["ORD-2345 amended", "ord–234 vacated", "ORD-234 extended"],
  );
  expect(flags.map((f) => f.refs)).toEqual([
    ["S1", "S3"],
    ["S1", "S4"],
  ]);
  expect(reviewSteps(flags)).toEqual([
    "Check whether a later notice changes the operative dates",
    "Record the verified outcome and remaining follow-ups",
  ]);
  expect(reviewSteps([])).toBeUndefined();
});
