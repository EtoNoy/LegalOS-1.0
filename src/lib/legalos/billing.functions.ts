import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import { z } from 'zod';

const paymentHistoryInput = z.object({ firmId: z.uuid(), invoiceId: z.uuid() });

export const getInvoicePaymentHistory = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => paymentHistoryInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const permission = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner', 'solicitor'] });
    if (permission.error) throw new Error(permission.error.message);
    if (!permission.data) throw new Error('Billing information is restricted to firm owners and solicitors.');
    const result = await context.supabase.from('payments')
      .select('id,invoice_id,amount_cents,method,paid_on,created_at', { count: 'exact' })
      .eq('firm_id', data.firmId).eq('invoice_id', data.invoiceId)
      .order('paid_on', { ascending: false }).order('created_at', { ascending: false }).limit(500);
    if (result.error) throw new Error(result.error.message);
    return { records: result.data ?? [], total: result.count ?? 0 };
  });

const paymentTotalsInput = z.object({ firmId: z.uuid(), invoiceIds: z.array(z.uuid()).max(10000) });

export const getInvoicePaymentTotals = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => paymentTotalsInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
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
  idempotencyKey: z.uuid(),
});

export const recordInvoicePayment = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => paymentInput.parse(input))
  .handler(async ({ data, context }) => {
    // The idempotent overload is introduced by a forward migration; keep this
    // cast local until the generated database types are refreshed.
    const paymentRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: string | null; error: { message: string } | null }>;
    const result = await paymentRpc('record_invoice_payment', {
      _firm_id: data.firmId,
      _invoice_id: data.invoiceId,
      _amount_cents: data.amountCents,
      _method: data.method,
      _paid_on: data.paidOn,
      _idempotency_key: data.idempotencyKey,
    });
    if (result.error) throw new Error(result.error.message);
    return { id: result.data as string };
  });


export const getFirmBillingSummary = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => z.object({ firmId: z.uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    // This RPC is introduced by a repository migration; keep the cast narrow
    // until generated Supabase types are refreshed from the deployed schema.
    const summaryRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: Array<{
      outstanding_invoices: number | string;
      overdue_invoices: number | string;
      outstanding_cents: number | string;
      overdue_cents: number | string;
    }> | null; error: { message: string } | null }>;
    const result = await summaryRpc('get_firm_billing_summary', {
      _firm_id: data.firmId,
    });
    if (result.error) throw new Error(result.error.message);
    const summary = result.data?.[0];
    return {
      outstandingInvoices: Number(summary?.outstanding_invoices ?? 0),
      overdueInvoices: Number(summary?.overdue_invoices ?? 0),
      outstandingCents: Number(summary?.outstanding_cents ?? 0),
      overdueCents: Number(summary?.overdue_cents ?? 0),
    };
  });
