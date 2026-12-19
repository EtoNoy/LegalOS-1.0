import { z } from "zod";
import { decimalAmount, parseCents } from "./billing-decimal";

export const reportRequest = z
  .object({ firmId: z.uuid(), from: z.iso.date(), to: z.iso.date() })
  .strict()
  .refine(
    ({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 30 * 86400000,
    "Choose up to 31 consecutive days.",
  );

const payment = z.object({
  id: z.uuid(),
  paid_on: z.iso.date(),
  amount_cents: z.number().int().positive().safe(),
  method: z.enum(["bank_transfer", "card_external", "cash", "cheque", "other"]).nullable(),
  invoices: z.object({
    number: z.string().trim().min(1),
    currency: z.enum(["AUD", "NZD", "USD", "GBP"]),
  }),
});

export function reconcile(rows: unknown[], count: number | null) {
  if (count === null || count !== rows.length || count > 1000)
    throw new Error("Incomplete report. Choose a shorter date range.");
  const ids = new Set<string>();
  const totals = new Map<
    string,
    { currency: string; method: string; count: number; cents: number }
  >();
  const records = rows.map((raw) => {
    const parsed = payment.safeParse(raw);
    if (!parsed.success || ids.has(parsed.data.id))
      throw new Error("Cannot verify all payments and invoice currencies.");
    const row = parsed.data;
    ids.add(row.id);
    const currency = row.invoices.currency;
    const method = row.method ?? "unspecified";
    const key = currency + "-" + method;
    const group = totals.get(key) ?? { currency, method, count: 0, cents: 0 };
    group.count++;
    group.cents += row.amount_cents;
    if (group.cents > 9_000_000_000_000_000)
      throw new Error("Total too large. Choose a shorter date range.");
    totals.set(key, group);
    return [
      row.paid_on,
      row.id,
      row.invoices.number,
      method,
      currency,
      decimalAmount(row.amount_cents),
    ];
  });
  return {
    records,
    groups: Array.from(totals.values()).sort(
      (a, b) => a.currency.localeCompare(b.currency) || a.method.localeCompare(b.method),
    ),
  };
}

export function compareAmount(raw: string, recorded: number) {
  if (!raw.trim()) return "—";
  const cents = parseCents(raw);
  if (!Number.isFinite(cents)) return "Check amount";
  const difference = cents - recorded;
  return difference === 0
    ? "Matches"
    : decimalAmount(Math.abs(difference)) + (difference > 0 ? " over" : " short");
}
