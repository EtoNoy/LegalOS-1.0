import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { attachFirmSession } from "./auth-attachment";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const request = z.object({ firmId: z.uuid(), invoiceId: z.uuid(), paymentId: z.uuid() }).strict();
const label = z.string().trim().min(1).max(300);
const record = z.object({
  id: z.uuid(),
  amount_cents: z.number().int().positive().safe(),
  paid_on: z.iso.date(),
  method: z.string().nullable(),
  firms: z.object({ name: label }),
  invoices: z.object({
    number: label,
    currency: z.enum(["AUD", "NZD", "USD", "GBP"]),
    status: z.enum(["paid", "partially_paid"]),
    client_id: z.uuid().nullable(),
    clients: z.object({ name: label }).nullable(),
  }),
});

export const loadPaymentReceipt = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) => request.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const permission = await context.supabase.rpc("has_firm_role", {
      _firm: data.firmId,
      _roles: ["owner", "solicitor"],
    });
    if (permission.error || !permission.data) throw new Error("Billing access required.");
    // One RLS snapshot, including the composite invoice/firm and client/firm joins.
    const result = await context.supabase
      .from("payments")
      .select(
        "id,amount_cents,paid_on,method,firms!inner(name),invoices!inner(number,currency,status,client_id,clients(name))",
      )
      .eq("firm_id", data.firmId)
      .eq("invoice_id", data.invoiceId)
      .eq("id", data.paymentId)
      .maybeSingle();
    const parsed = record.safeParse(result.data);
    if (
      result.error ||
      !parsed.success ||
      parsed.data.id !== data.paymentId ||
      (parsed.data.invoices.client_id && !parsed.data.invoices.clients)
    ) {
      throw new Error("Receipt unavailable. Check the payment and your billing access.");
    }
    const payment = parsed.data;
    return {
      reference: payment.id,
      amountCents: payment.amount_cents,
      paidOn: payment.paid_on,
      currency: payment.invoices.currency,
      method: payment.method,
      invoiceNumber: payment.invoices.number,
      firm: payment.firms.name,
      client: payment.invoices.clients?.name ?? null,
    };
  });
