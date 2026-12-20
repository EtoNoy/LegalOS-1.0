import { z } from "zod";
import { decimalAmount, parseCents, parseQuantity } from "./billing-decimal";
import type { Phase } from "./cost-review";
export const revisionScope = z.strictObject({
  firmId: z.uuid(),
  clientId: z.uuid(),
  matterId: z.uuid(),
  currency: z.enum(["AUD", "GBP", "USD", "NZD"]),
});
const amount = z.number().int().min(0).max(9000000000000000);
export const savedPhases = z
  .array(
    z.strictObject({
      name: z.string().trim().min(1).max(100),
      rate: amount.positive(),
      millis: z.number().int().positive().max(1000000000),
    }),
  )
  .max(20);
export const costPlan = z.strictObject({
  budget: amount.positive(),
  extra: amount,
  billed: amount,
  phases: savedPhases,
});
export type CostPlan = z.infer<typeof costPlan>;
export const decision = revisionScope
  .extend({
    expected: z.number().int().nonnegative(),
    action: z.enum(["submit", "approved", "returned", "withdrawn"]),
    note: z.string().trim().min(1).max(1000),
    plan: costPlan.nullable(),
  })
  .refine((d) => (d.action === "submit") === (d.plan !== null));
export function capturePlan(budget: string, extra: string, billed: number, phases: Phase[]) {
  const parsed = costPlan.safeParse({
    budget: parseCents(budget),
    extra: extra.trim() ? parseCents(extra) : 0,
    billed,
    phases: phases.map((p) => ({
      name: p.name,
      millis: Math.round(parseQuantity(p.hours) * 1000),
      rate: parseCents(p.rate),
    })),
  });
  return parsed.success ? parsed.data : null;
}
export function restorePlan(p: CostPlan) {
  return {
    budget: decimalAmount(p.budget),
    extra: decimalAmount(p.extra),
    phases: p.phases.map((item) => ({
      name: item.name,
      hours: String(item.millis / 1000),
      rate: decimalAmount(item.rate),
    })),
  };
}
