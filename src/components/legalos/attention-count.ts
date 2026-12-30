type Counts = {
  canViewBilling: boolean;
  overdueInvoices: number;
  overdueTasks: number;
  newEnquiries: number;
  unresolvedCourtDates: number;
};
export function attentionCount(
  counts: Counts | undefined,
  enabled: Record<"billing" | "tasks" | "court" | "enquiries", boolean>,
) {
  if (!counts) return 0;
  return (
    (enabled.tasks ? counts.overdueTasks : 0) +
    (enabled.billing && counts.canViewBilling ? counts.overdueInvoices : 0) +
    (enabled.enquiries ? counts.newEnquiries : 0) +
    (enabled.court ? counts.unresolvedCourtDates : 0)
  );
}
