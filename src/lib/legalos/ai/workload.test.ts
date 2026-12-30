import { it, expect } from "vitest";
import { workloadIntent, queues } from "./workload";

it.each(queues)("maps %s to the exact register", (queue) => {
  expect(workloadIntent("Show me all " + queue, undefined)).toEqual({ queue, list: true });
  expect(workloadIntent("Which ones?", undefined, queue)).toEqual({ queue, list: true });
});
it("does not drop a person's name or other constraints", () => {
  expect(workloadIntent("Show overdue tasks for Alex", undefined)).toBeUndefined();
  expect(workloadIntent("Show them", undefined)).toBeUndefined();
  expect(workloadIntent("How many overdue invoices last year?", undefined)).toBeUndefined();
});
it("distinguishes inaccessible data from zero", () => {
  const counts = {
    canViewBilling: false,
    overdueInvoices: 95,
    openTasks: 0,
    overdueTasks: 0,
    newEnquiries: 0,
    unresolvedCourtDates: 0,
    courtDatesAvailable: false,
  };
  expect(workloadIntent("Daily brief", counts)?.answer).toContain("Court status unavailable");
  expect(workloadIntent("Count overdue invoices", counts)?.answer).toContain("unavailable");
  expect(workloadIntent("Count open tasks", counts)?.answer).toContain("shows 0");
  expect(
    workloadIntent("Count overdue invoices", { ...counts, canViewBilling: true })?.answer,
  ).toContain("95");
});
