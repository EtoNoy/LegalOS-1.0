export const queues = [
  "overdue tasks",
  "new enquiries",
  "matters awaiting clients",
  "stale enquiries",
  "open tasks",
] as const;
export type Queue = (typeof queues)[number];
export type Workload = {
  overdueTasks: number;
  newEnquiries: number;
  unresolvedCourtDates: number;
  overdueInvoices: number;
  canViewBilling: boolean;
  clients?: number;
  matters?: number;
  openTasks?: number;
  staleEnquiries?: number;
  awaitingClientMatters?: number;
  dueToday?: number;
  mattersWithoutNextAction?: number;
  courtDatesAvailable?: boolean;
};
export function workloadIntent(
  question: string,
  counts: Workload | undefined,
  last?: Queue,
): { answer?: string; queue?: Queue; list?: boolean } | undefined {
  const query = question
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[?.!]+$/, "");
  const court = counts?.courtDatesAvailable === false ? undefined : counts?.unresolvedCourtDates;
  const billing = counts?.canViewBilling ? counts.overdueInvoices : undefined;
  const metrics: Record<string, number | undefined> = {
    "overdue tasks": counts?.overdueTasks,
    "open tasks": counts?.openTasks,
    "tasks due later today": counts?.dueToday,
    "new enquiries": counts?.newEnquiries,
    "stale enquiries": counts?.staleEnquiries,
    "unresolved court dates": court,
    "overdue invoices": billing,
    clients: counts?.clients,
    matters: counts?.matters,
    "matters awaiting clients": counts?.awaitingClientMatters,
    "matters without a next action": counts?.mattersWithoutNextAction,
  };
  if (
    /^(?:daily brief(?:ing)?|morning brief(?:ing)?|brief me|what needs attention(?: today)?|show (?:my |the )?workload)$/.test(
      query,
    )
  ) {
    if (!counts) return { answer: "Dashboard unavailable. Try again after it loads." };
    const priorities = [
      "unresolved court dates",
      "overdue tasks",
      "tasks due later today",
      "stale enquiries",
      "new enquiries",
      "matters awaiting clients",
      "matters without a next action",
      "overdue invoices",
    ];
    const items = priorities.filter((k) => metrics[k]).map((k) => metrics[k] + " · " + k);
    if (court === undefined) items.push("Court status unavailable. Check the calendar.");
    return {
      answer:
        "Firm attention summary\n" +
        (items.join("\n") || "No flags in the available dashboard categories.") +
        "\nCheck the original deadlines before acting.",
    };
  }
  if (last && /^(?:show|list|which)(?: me)? (?:them|those|ones|are they)$/.test(query))
    return { queue: last, list: true };
  const list = /^(?:show|list|find)(?: me)? (?:the |all )?(.+)$/.exec(query)?.[1];
  const queue = queues.find((k) => k === list);
  if (queue) return { queue, list: true };
  const metric = /^(?:how many |count |what about )(.+?)(?: are there| do we have)?$/.exec(
    query,
  )?.[1];
  if (!metric || !Object.hasOwn(metrics, metric)) return;
  const follow = queues.find((k) => k === metric);
  return {
    answer:
      metrics[metric] === undefined
        ? "This total is unavailable in your dashboard."
        : "Your dashboard shows " + metrics[metric] + " for “" + metric + "”.",
    ...(follow ? { queue: follow } : {}),
  };
}
