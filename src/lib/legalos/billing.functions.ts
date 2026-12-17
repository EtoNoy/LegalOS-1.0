import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { attachFirmSession } from '@/lib/legalos/auth-attachment';
import { z } from 'zod';
import { loadFirmMemberDirectory } from '@/lib/legalos/member-directory';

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
    const summaryRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: Array<{
      currency?: string;
      outstanding_invoices: number | string;
      overdue_invoices: number | string;
      outstanding_cents: number | string;
      overdue_cents: number | string;
    }> | null; error: { message: string; code?: string } | null }>;
    const result = await summaryRpc('get_firm_billing_summary_by_currency', {
      _firm_id: data.firmId,
    });
    if (result.error) {
      const missingCurrencySummary = result.error.code === 'PGRST202'
        || /get_firm_billing_summary_by_currency.*(not found|schema cache)|could not find the function/i.test(result.error.message);
      if (!missingCurrencySummary) throw new Error(result.error.message);
      const legacy = await summaryRpc('get_firm_billing_summary', { _firm_id: data.firmId });
      if (legacy.error) throw new Error(legacy.error.message);
      const row = legacy.data?.[0];
      return {
        currencyAware: false,
        currencies: [],
        legacyCounts: {
          outstandingInvoices: Number(row?.outstanding_invoices ?? 0),
          overdueInvoices: Number(row?.overdue_invoices ?? 0),
        },
      };
    }
    return {
      currencyAware: true,
      currencies: (result.data ?? []).map(row => ({
        currency: row.currency ?? 'AUD',
        outstandingInvoices: Number(row.outstanding_invoices),
        overdueInvoices: Number(row.overdue_invoices),
        outstandingCents: Number(row.outstanding_cents),
        overdueCents: Number(row.overdue_cents),
      })),
    };
  });


const invoiceDefaultsInput = z.object({ firmId: z.uuid() });

export const getFirmBillingDefaults = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => invoiceDefaultsInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const billingRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: {
      currency?: string; taxLabel?: string; taxRate?: number | string;
      paymentTermsDays?: number | string; invoicePrefix?: string; paymentInstructions?: string;
    } | null; error: { message: string } | null }>;
    const result = await billingRpc('get_firm_billing_defaults', { _firm: data.firmId });
    if (result.error) throw new Error(result.error.message);
    const defaults = result.data;
    return {
      currency: defaults?.currency ?? 'AUD',
      taxLabel: defaults?.taxLabel ?? 'GST',
      taxRate: Number(defaults?.taxRate ?? 0),
      paymentTermsDays: Number(defaults?.paymentTermsDays ?? 14),
      invoicePrefix: defaults?.invoicePrefix ?? 'INV',
      paymentInstructions: defaults?.paymentInstructions ?? '',
    };
  });

const createInvoiceInput = z.object({
  firmId: z.uuid(),
  matterId: z.uuid().nullable().optional(),
  clientId: z.uuid().nullable().optional(),
  issuedOn: z.iso.date(),
  dueOn: z.iso.date().nullable().optional(),
  notes: z.string().max(5000).optional(),
  idempotencyKey: z.uuid(),
  items: z.array(z.object({
    description: z.string().trim().min(1).max(500),
    quantity: z.number().positive().max(1_000_000).refine(value => Math.round(value * 1000) === value * 1000, 'Use up to three decimal places.'),
    unitPriceCents: z.number().int().min(0).max(9_000_000_000_000_000),
    timeEntryId: z.uuid().optional(),
  })).min(1).max(100),
});

export const createFirmInvoice = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => createInvoiceInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const invoiceRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: string | null; error: { message: string } | null }>;
    const result = await invoiceRpc('create_firm_invoice', {
      _firm: data.firmId,
      _matter: data.matterId ?? null,
      _client: data.clientId ?? null,
      _issued_on: data.issuedOn,
      _due_on: data.dueOn ?? null,
      _notes: data.notes ?? null,
      _items: data.items.map(item => ({
        description: item.description,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        timeEntryId: item.timeEntryId ?? null,
      })),
      _idempotency_key: data.idempotencyKey,
    });
    if (result.error) throw new Error(result.error.message);
    if (!result.data) throw new Error('The invoice was not created.');
    return { id: result.data };
  });


const invoiceItemsInput = z.object({ firmId: z.uuid(), invoiceId: z.uuid() });

export const getFirmInvoiceItems = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => invoiceItemsInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const access = await context.supabase.rpc('has_firm_role', { _firm: data.firmId, _roles: ['owner', 'solicitor'] });
    if (access.error) throw new Error(access.error.message);
    if (!access.data) throw new Error('Billing information is restricted to firm owners and solicitors.');
    const itemsRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: Array<{
      id: string; description: string; quantity: number | string;
      unit_price_cents: number | string; line_total_cents: number | string; position: number;
      source_time_entry_id: string | null;
    }> | null; error: { message: string } | null }>;
    const result = await itemsRpc('get_firm_invoice_items', { _firm: data.firmId, _invoice: data.invoiceId });
    if (result.error) throw new Error(result.error.message);
    return result.data ?? [];
  });


const issueInvoiceInput = z.object({ firmId: z.uuid(), invoiceId: z.uuid() });

export const issueFirmInvoice = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator((input) => issueInvoiceInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const issueRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: string | null; error: { message: string } | null }>;
    const result = await issueRpc('issue_firm_invoice', { _firm: data.firmId, _invoice: data.invoiceId });
    if (result.error) throw new Error(result.error.message);
    if (!result.data) throw new Error('The invoice could not be issued.');
    return { id: result.data };
  });


const firmTimeEntriesInput = z.object({
  firmId: z.uuid(),
  offset: z.number().int().min(0).max(10000000).default(0),
  limit: z.number().int().min(1).max(100).default(100),
});

/** Firm-wide time register. The table's RLS keeps matter ethical walls in force. */
export const getFirmTimeEntries = createServerFn({ method: 'GET' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator(input => firmTimeEntriesInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const permission = await context.supabase.rpc('has_firm_role', {
      _firm: data.firmId,
      _roles: ['owner', 'solicitor'],
    });
    if (permission.error) throw new Error(permission.error.message);
    if (!permission.data) throw new Error('Time and billing records are restricted to firm owners and solicitors.');

    const result = await context.supabase.from('matter_time_entries')
      .select('id,firm_id,matter_id,user_id,description,duration_minutes,work_date,billable,created_at,updated_at', { count: 'exact' })
      .eq('firm_id', data.firmId)
      .order('work_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    if (result.error) throw new Error(result.error.message);

    const records = result.data ?? [];
    const matterIds = [...new Set(records.map(entry => entry.matter_id))];
    const [mattersResult, members] = await Promise.all([
      matterIds.length
        ? context.supabase.from('matters').select('id,title,reference,client_id').eq('firm_id', data.firmId).in('id', matterIds)
        : Promise.resolve({ data: [], error: null }),
      loadFirmMemberDirectory(context.supabase, data.firmId),
    ]);
    if (mattersResult.error) throw new Error(mattersResult.error.message);
    const matters = mattersResult.data ?? [];
    const clientIds = [...new Set(matters.map(matter => matter.client_id).filter((id): id is string => !!id))];
    const clientsResult = clientIds.length
      ? await context.supabase.from('clients').select('id,name').eq('firm_id', data.firmId).in('id', clientIds)
      : { data: [], error: null };
    if (clientsResult.error) throw new Error(clientsResult.error.message);

    const matterById = new Map(matters.map(matter => [matter.id, matter]));
    const clientById = new Map((clientsResult.data ?? []).map(client => [client.id, client.name]));
    const memberById = new Map(members.map(member => [member.user_id, member.full_name || member.email || 'Firm member']));
    const timeEntryIds = records.map(entry => entry.id);
    const billingStatusRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: Array<{ time_entry_id: string; invoice_id: string; invoice_number: string; invoice_status: string }> | null; error: { message: string } | null }>;
    const billingStatusResult = await billingStatusRpc('get_firm_time_entry_billing_status', { _firm: data.firmId, _time_entry_ids: timeEntryIds });
    let timeBillingReady = true;
    if (billingStatusResult.error) {
      const message = billingStatusResult.error.message.toLowerCase();
      if (message.includes('get_firm_time_entry_billing_status') || message.includes('schema cache')) {
        timeBillingReady = false;
      } else {
        throw new Error(billingStatusResult.error.message);
      }
    }
    const billingStatusByEntry = new Map((timeBillingReady ? billingStatusResult.data ?? [] : []).map(link => [link.time_entry_id, link]));
    return {
      records: records.map(entry => {
        const matter = matterById.get(entry.matter_id);
        const billingLink = billingStatusByEntry.get(entry.id);
        return {
          ...entry,
          matter_title: matter?.title ?? 'Matter not available',
          matter_reference: matter?.reference ?? null,
          client_name: matter?.client_id ? clientById.get(matter.client_id) ?? null : null,
          user_name: memberById.get(entry.user_id) ?? 'Firm member',
          invoiced: !!billingLink,
          invoice_id: billingLink?.invoice_id ?? null,
          invoice_number: billingLink?.invoice_number ?? null,
          invoice_status: billingLink?.invoice_status ?? null,
        };
      }),
      timeBillingReady,
      total: result.count ?? 0,
      offset: data.offset,
      limit: data.limit,
    };
  });


const voidInvoiceInput = z.object({
  firmId: z.uuid(),
  invoiceId: z.uuid(),
  reason: z.string().trim().min(1).max(1000),
});

export const voidFirmInvoice = createServerFn({ method: 'POST' })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .inputValidator(input => voidInvoiceInput.parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as (
      functionName: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: string | null; error: { message: string } | null }>;
    const result = await rpc('void_firm_invoice', {
      _firm: data.firmId,
      _invoice: data.invoiceId,
      _reason: data.reason,
    });
    if (result.error) throw new Error(result.error.message);
    if (!result.data) throw new Error('The invoice could not be voided.');
    return { id: result.data };
  });
