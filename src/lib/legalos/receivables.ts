import { z } from "zod";
import { formatBillingAmount } from "./billing-decimal";

export const bands = [
  "No due date",
  "Not overdue",
  "1–30 days",
  "31–60 days",
  "61–90 days",
  "91+ days",
] as const;
const label = z.string().trim().min(1);
const name = z.object({ name: label });
const client = z.object({ client_id: z.uuid().nullable(), clients: name.nullable() });
const cents = z.number().int().nonnegative().safe();
const record = client.extend({
  id: z.uuid(),
  number: label,
  amount_cents: cents,
  currency: z.enum(["AUD", "NZD", "GBP", "USD"]),
  issued_on: z.iso.date(),
  due_on: z.iso.date().nullable(),
  status: z.enum(["sent", "partially_paid", "overdue"]),
  matter_id: z.uuid().nullable(),
  matters: client.extend({ reference: z.string().nullable() }).nullable(),
  firms: name,
  payments: z.array(z.object({ amount_cents: cents.positive() })),
  counts: z.tuple([z.object({ count: cents })]),
});
export function age(due: string | null, today: string) {
  const days = due === null ? null : Math.max(0, (Date.parse(today) - Date.parse(due)) / 86400000);
  const band =
    days === null ? 0 : days === 0 ? 1 : days <= 30 ? 2 : days <= 60 ? 3 : days <= 90 ? 4 : 5;
  return { days, band };
}
export function sum(values: number[]) {
  const total = values.reduce((a, b) => a + b, 0);
  if (!Number.isSafeInteger(total)) throw Error("Total exceeds supported precision.");
  return total;
}
export function receivables(input: unknown, count: number | null, today: string) {
  const records = z.array(record).parse(input);
  if (records.length !== count || new Set(records.map((r) => r.id)).size !== count)
    throw Error("Incomplete invoices");
  return records
    .flatMap((r) => {
      const owner = r.matters ?? r;
      if (
        Boolean(r.matter_id) !== Boolean(r.matters) ||
        Boolean(owner.client_id) !== Boolean(owner.clients) ||
        (r.client_id && r.client_id !== owner.client_id) ||
        r.counts[0].count !== r.payments.length ||
        (r.status === "partially_paid" && !r.payments.length)
      )
        throw Error("Incomplete invoice details");
      const paid = sum(r.payments.map((p) => p.amount_cents));
      if (paid > r.amount_cents) throw Error("Payment mismatch");
      const balance = r.amount_cents - paid;
      return balance
        ? [
            {
              id: r.id,
              number: r.number,
              currency: r.currency,
              issued: r.issued_on,
              due: r.due_on,
              clientId: owner.client_id,
              client: owner.clients?.name ?? "Unassigned",
              firm: r.firms.name,
              reference: r.matters?.reference ?? "",
              total: r.amount_cents,
              paid,
              balance,
              ...age(r.due_on, today),
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31") || a.id.localeCompare(b.id),
    );
}
export type Debt = ReturnType<typeof receivables>[number];
export function accountRows(rows: Debt[], id: string, currency: string) {
  const account = rows.filter((r) => r.clientId === id && r.currency === currency);
  if (!account.length) throw Error("Account unavailable");
  return account;
}
export function reminder(rows: Debt[], today: string) {
  const first = rows[0];
  if (
    !first?.clientId ||
    rows.some(
      (r) =>
        r.clientId !== first.clientId || r.currency !== first.currency || r.firm !== first.firm,
    )
  )
    throw Error("Select one account");
  const late = rows.filter((r) => r.band >= 2);
  if (!late.length) return "";
  const money = (v: number) => formatBillingAmount(v, first.currency);
  return [
    "Subject: Outstanding invoices from " + first.firm,
    "",
    "Dear " + first.client + ",",
    "",
    "Our records on " + today + " show the following overdue balances:",
    "",
    ...late.map((r) => r.number + " · due " + r.due + " · " + money(r.balance)),
    "",
    "Total overdue: " + money(sum(late.map((r) => r.balance))),
    "",
    "If you have already paid, please let us know so we can reconcile our records. Otherwise, please arrange payment or contact us to discuss the outstanding invoices.",
    "",
    "Kind regards,",
    first.firm,
  ].join("\n");
}
