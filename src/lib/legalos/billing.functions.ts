import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import { z } from 'zod';

const paymentTotalsInput = z.object({ firmId: z.uuid(), invoiceIds: z.array(z.uuid()).max(10000) });

export const getInvoicePaymentTotals = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => paymentTotalsInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!data.invoiceIds.length) return [];
    const result = await context.supabase.rpc('get_invoice_payment_totals', {
      _firm_id: data.firmId,
      _invoice_ids: data.invoiceIds,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data ?? [];
  });

const paymentInput = z.object({
  firmId: z.uuid(),
  invoiceId: z.uuid(),
  amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  method: z.enum(['bank_transfer', 'cash', 'card_external', 'cheque', 'other']),
  paidOn: z.iso.date(),
});

export const recordInvoicePayment = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => paymentInput.parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc('record_invoice_payment', {
      _firm_id: data.firmId,
      _invoice_id: data.invoiceId,
      _amount_cents: data.amountCents,
      _method: data.method,
      _paid_on: data.paidOn,
    });
    if (result.error) throw new Error(result.error.message);
    return { id: result.data as string };
  });
