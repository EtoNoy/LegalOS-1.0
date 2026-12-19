import { z } from "zod";
import { decimalAmount, invoicePreview, parseCents } from "./billing-decimal";
import type { reviewTime } from "./time-billing.functions";
export type Work = Awaited<ReturnType<typeof reviewTime>>[number];
export const draftRequest = z
  .strictObject({
    firmId: z.uuid(),
    clientId: z.uuid(),
    matterId: z.uuid(),
    issued: z.iso.date(),
    currency: z.enum(["AUD", "GBP", "NZD", "USD"]),
    tax: z.number().min(0).max(100),
    notes: z.string().max(5000),
    lines: z
      .array(
        z.strictObject({
          id: z.uuid(),
          updated: z.iso.datetime({ offset: true }),
          description: z.string().trim().min(1).max(500),
          rate: z.number().int().positive().max(100000000),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine((d) => new Set(d.lines.map((l) => l.id)).size === d.lines.length);
export function price(minutes: number, rate: string) {
  const cents = parseCents(rate);
  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    cents > 100000000 ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 1440
  )
    return NaN;
  return Math.floor((minutes * cents + 30) / 60);
}
export function estimate(lines: { minutes: number; rate: string }[], tax: number) {
  return invoicePreview(
    lines.map((l) => ({ quantity: "1", unitPrice: decimalAmount(price(l.minutes, l.rate)) })),
    tax,
  );
}
export function audit(rows: Work[]) {
  const counts = new Map<string, number>();
  const key = (r: Work) =>
    JSON.stringify([
      r.matterId,
      r.userId,
      r.date,
      r.minutes,
      r.description.trim().toLowerCase().replace(/\s+/g, " "),
    ]);
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return rows.map((r) => ({
    ...r,
    duplicate: counts.get(key(r))! > 1,
    changed: !!r.link && r.updated !== r.link.updated,
  }));
}

export type Allocation = {
  time_id: string;
  matter_id: string;
  minutes: number;
  hourly_cents: number;
  position: number;
  source_updated_at: string;
};
export function reconcileTime(
  links: Allocation[],
  logs: {
    id: string;
    matter_id: string;
    updated_at: string;
    billable: boolean;
    duration_minutes: number;
    work_date: string;
  }[],
) {
  return links.map((link) => {
    const current = logs.find((log) => log.id === link.time_id && log.matter_id === link.matter_id);
    return {
      line: link.position + 1,
      minutes: link.minutes,
      rate: link.hourly_cents,
      amount: Math.floor((link.minutes * link.hourly_cents + 30) / 60),
      status: !current
        ? "Source unavailable"
        : !current.billable
          ? "Now non-billable"
          : current.updated_at !== link.source_updated_at ||
              current.duration_minutes !== link.minutes
            ? "Source changed"
            : "Matches work log",
      date: current?.work_date ?? null,
      currentMinutes: current?.duration_minutes ?? null,
    };
  });
}
