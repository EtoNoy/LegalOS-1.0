type Bill = { status: string; currency: string; due_on: string | null };
export function collectible(invoice: Bill, balance: number) {
  return !["paid", "void", "draft"].includes(invoice.status) && balance > 0;
}
export function matchesDue(invoice: Bill, balance: number, today: string, window: string) {
  if (window === "all") return true;
  if (!collectible(invoice, balance)) return false;
  if (!invoice.due_on) return window === "missing";
  const days = (Date.parse(invoice.due_on) - Date.parse(today)) / 86400000;
  switch (window) {
    case "today":
      return days === 0;
    case "week":
      return days >= 1 && days <= 7;
    case "late":
      return days <= -30;
    default:
      return false;
  }
}
export function outstandingByCurrency<T extends Bill>(rows: T[], balance: (row: T) => number) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const amount = balance(row);
    if (collectible(row, amount))
      totals.set(row.currency, (totals.get(row.currency) ?? 0) + amount);
  }
  return [...totals].sort(([a], [b]) => a.localeCompare(b));
}
