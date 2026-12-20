import { z } from "zod";
import { buildCrmCsv } from "./crm-utils";
import { decimalAmount, parseCents, invoicePreview } from "./billing-decimal";

const cents = z.number().int().nonnegative().safe();
const position = z.number().int().min(0).max(99);
const invoice = z.object({
  id: z.uuid(),
  number: z.string().trim().min(1),
  issued_on: z.iso.date(),
  status: z.enum(["draft", "paid", "sent", "partially_paid", "overdue"]),
  currency: z.enum(["AUD", "GBP", "NZD", "USD"]),
  amount_cents: cents,
  subtotal_cents: cents,
  tax_cents: cents,
  invoice_items: z
    .array(z.object({ description: z.string(), line_total_cents: cents, position }))
    .max(100),
  time_invoice_links: z.array(z.object({ position })).max(100),
});
export type Charge = z.infer<typeof invoice>;
export function history(raw: unknown, count: number | null) {
  const rows = z.array(invoice).max(1000).parse(raw);
  if (rows.length !== count || new Set(rows.map((r) => r.id)).size !== count)
    throw Error("Incomplete invoice history");
  for (const r of rows) {
    const items = r.invoice_items.sort((a, b) => a.position - b.position);
    if (
      items.some((l, i) => l.position !== i) ||
      r.time_invoice_links.some((l) => !items[l.position]) ||
      (items.length &&
        (items.reduce((n, l) => n + l.line_total_cents, 0) !== r.subtotal_cents ||
          r.subtotal_cents + r.tax_cents !== r.amount_cents))
    )
      throw Error("Inconsistent invoice history");
    r.time_invoice_links.sort((a, b) => a.position - b.position);
  }
  return rows;
}
export type Proposal = {
  id: string;
  date: string;
  description: string;
  wording: string;
  amount: number;
};
const normal = (text: string) => text.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
export function compareCharges(rows: Charge[], proposed: Proposal[]) {
  const lines = rows.flatMap((r) =>
    r.invoice_items.map((i) => ({
      number: r.number,
      issued: r.issued_on,
      status: r.status,
      position: i.position,
      description: i.description,
      text: normal(i.description),
      amount: i.line_total_cents,
      linked: r.time_invoice_links.some((l) => l.position === i.position),
    })),
  );
  return proposed.map((p) => {
    const internal = normal(p.description),
      wording = normal(p.wording);
    const matches = lines
      .flatMap((l) => {
        const reasons: string[] = [];
        if (l.text && (l.text === internal || l.text === wording)) reasons.push("Same wording");
        if (l.text.includes(p.date)) reasons.push("Work date in line");
        if (l.amount === p.amount) reasons.push("Same fee");
        if (!reasons.length || (reasons.length === 1 && reasons[0] === "Same fee")) return [];
        return [{ ...l, reasons }];
      })
      .sort((a, b) => b.reasons.length - a.reasons.length || b.issued.localeCompare(a.issued));
    return { entry: p, matches };
  });
}
export type Phase = { name: string; hours: string; rate: string };
export function phaseFee(p: Phase) {
  return invoicePreview([{ quantity: p.hours, unitPrice: p.rate }], 0)?.total ?? NaN;
}
export function forecast(
  rows: Charge[],
  selected: number,
  budget: string,
  future: string,
  phases: Phase[] = [],
) {
  if (phases.length > 20 || phases.some((p) => !p.name.trim() || !(phaseFee(p) > 0))) return null;
  const planned = phases.reduce((n, p) => n + phaseFee(p), 0);
  const issued = rows.filter((r) => r.status !== "draft").reduce((n, r) => n + r.amount_cents, 0);
  const drafts = rows.filter((r) => r.status === "draft").reduce((n, r) => n + r.amount_cents, 0);
  const extra = future.trim() ? parseCents(future) : 0;
  const limit = budget.trim() ? parseCents(budget) : null;
  const total = issued + drafts + selected + extra + planned;
  if (
    !Number.isSafeInteger(total) ||
    selected < 0 ||
    !Number.isSafeInteger(selected) ||
    (limit !== null && !(limit > 0))
  )
    return null;
  const status =
    limit === null
      ? "No estimate"
      : total > limit
        ? "Above estimate"
        : total === limit
          ? "At estimate"
          : BigInt(total) * 5n >= BigInt(limit) * 4n
            ? "Near estimate"
            : "Below estimate";
  return {
    issued,
    drafts,
    extra,
    total,
    limit,
    status,
    remaining: limit === null ? null : limit - total,
  };
}
export function costCsv(
  matter: string,
  currency: string,
  rows: Charge[],
  selected: number,
  projection: NonNullable<ReturnType<typeof forecast>>,
  phases: Phase[] = [],
) {
  return buildCrmCsv(
    ["Matter", "Currency", "Category", "Invoice", "Issued", "Status", "Amount including tax"],
    [
      ...rows.map((r) => [
        matter,
        currency,
        "Invoice",
        r.number,
        r.issued_on,
        r.status,
        decimalAmount(r.amount_cents),
      ]),
      ...phases.map((p) => [
        matter,
        currency,
        "Planned work · " + p.name + " · " + p.hours + " h at " + p.rate,
        "",
        "",
        "",
        decimalAmount(phaseFee(p)),
      ]),
      ...(
        [
          ["Proposed draft", selected],
          ["Further costs", projection.extra],
          ["Projected total", projection.total],
          ["Estimate", projection.limit],
        ] as const
      ).map(([name, amount]) => [
        matter,
        currency,
        name,
        "",
        "",
        "",
        amount === null ? "" : decimalAmount(amount),
      ]),
    ],
  );
}
