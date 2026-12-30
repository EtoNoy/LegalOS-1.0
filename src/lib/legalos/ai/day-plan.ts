import type { Workload, Queue } from "./workload";
export function dayPlan(c: Workload) {
  const items: { label: string; count: number; queue?: Queue }[] = [];
  function add(label: string, count?: number, queue?: Queue) {
    if (count && count > 0) items.push({ label, count, ...(queue ? { queue } : {}) });
  }
  if (c.courtDatesAvailable !== false) add("Confirm court outcomes", c.unresolvedCourtDates);
  add("Triage overdue tasks", c.overdueTasks, "overdue tasks");
  add("Check tasks due later today", c.dueToday);
  add("Follow up older enquiries", c.staleEnquiries, "stale enquiries");
  add("Set missing next actions", c.mattersWithoutNextAction);
  add("Review new enquiries", c.newEnquiries, "new enquiries");
  add("Chase client instructions", c.awaitingClientMatters, "matters awaiting clients");
  if (c.canViewBilling) add("Check overdue invoices", c.overdueInvoices);
  return items;
}
export function suggestedSteps(prompt: string) {
  if (/\b(?:hearing|trial|court|listing)\b/i.test(prompt))
    return [
      "Verify listing details against the latest court notice",
      "Review outstanding directions and preparation deadlines",
      "Confirm readiness and record follow-up actions",
    ];
  if (/\b(?:awaiting clients?|instructions|enquir(?:y|ies))\b/i.test(prompt))
    return [
      "Review outstanding instructions and recent correspondence",
      "Prepare a follow-up for solicitor review",
      "Check for a response and update next actions",
    ];
  if (/\b(?:contract|agreement|amendment)\b/i.test(prompt))
    return [
      "Identify the operative agreement and amendments",
      "Check defined terms and conflicting obligations",
      "Record issues for solicitor review",
    ];
  return [
    "Check source documents and verify key dates",
    "Reconcile discrepancies and missing evidence",
    "Record next steps for solicitor review",
  ];
}
