import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217113428_structured_invoice_creation.sql'),
  'utf8',
);
const functions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/billing.functions.ts'), 'utf8');
const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/billing-workspace.tsx'), 'utf8');

describe('Structured invoice creation', () => {
  it('stores invoice issue, client, tax and subtotal details with ordered line items', () => {
    expect(migration).toContain('add column if not exists client_id uuid');
    expect(migration).toContain('add column if not exists subtotal_cents bigint');
    expect(migration).toContain('add column if not exists tax_cents bigint');
    expect(migration).toContain('add column if not exists creation_key uuid');
    expect(migration).toContain('add column if not exists tax_label text');
    expect(migration).toContain('add column if not exists issued_at timestamptz');
    expect(migration).toContain('create unique index invoices_firm_creation_key_idx');
    expect(migration).toContain('create table public.invoice_items');
    expect(migration).toContain('unique (invoice_id, position)');
    expect(migration).toContain('line_total_cents bigint, "position" integer');
    expect(migration).toContain('foreign key (invoice_id, firm_id)');
  });

  it('restricts billing defaults and line item access to authorised firm lawyers', () => {
    expect(migration).toContain("public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[])");
    expect(migration).toContain('revoke all on function public.get_firm_billing_defaults(uuid) from public, anon');
    expect(migration).toContain('grant execute on function public.get_firm_billing_defaults(uuid) to authenticated');
    expect(migration).toContain('revoke all on function public.create_firm_invoice');
    expect(migration).toContain('revoke insert, update, delete on public.invoice_items from anon, authenticated');
    expect(migration).toContain('public.can_access_matter(_matter)');
    expect(migration).toContain('public.can_access_matter(i.matter_id)');
    const itemRpcStart = migration.indexOf('create or replace function public.get_firm_invoice_items');
    const createRpcStart = migration.indexOf('create or replace function public.create_firm_invoice');
    expect(migration.slice(itemRpcStart, createRpcStart)).toContain('as $');
    expect(migration.slice(itemRpcStart, createRpcStart)).toContain('$;');
  });

  it('calculates totals on the server and allocates invoice numbers under a transaction lock', () => {
    expect(migration).toContain('round(item_quantity * item_unit_price)::bigint');
    expect(migration).toContain('round(subtotal * tax_rate_value / 100)::bigint');
    expect(migration).toContain('pg_advisory_xact_lock(hashtextextended(_firm::text, 0))');
    expect(migration).toContain('firm_invoice_counters');
    expect(migration).toContain('where i.firm_id = _firm and i.creation_key = _idempotency_key');
    expect(migration).toContain('grant execute on function public.create_firm_invoice(uuid, uuid, uuid, date, date, text, jsonb, uuid) to authenticated');
    expect(migration).toContain('create or replace function public.issue_firm_invoice');
    expect(migration).toContain('grant execute on function public.issue_firm_invoice(uuid, uuid) to authenticated');
    expect(migration).toContain('does not email the client or initiate payment processing');
    const issueStart = migration.indexOf('create or replace function public.issue_firm_invoice');
    expect(migration.slice(issueStart)).toContain('from public.invoices i where i.id = _invoice and i.firm_id = _firm\n  for update;');
    expect(migration.slice(issueStart)).toContain('for update;');
    expect(migration).toContain("status,\n    issued_on, due_on, subtotal_cents, tax_cents, tax_rate, tax_label, notes, creation_key");
  });

  it('validates input at the server boundary and uses private no-store responses', () => {
    expect(functions).toContain('export const createFirmInvoice');
    expect(functions).toContain('export const issueFirmInvoice');
    expect(functions).toContain("issueRpc('issue_firm_invoice'");
    expect(functions).toContain("invoiceRpc('create_firm_invoice'");
    expect(functions).toContain('z.array(z.object({');
    expect(functions).toContain('unitPriceCents: z.number().int()');
    expect(functions).toContain('idempotencyKey: z.uuid()');
    expect(functions).toContain('_idempotency_key: data.idempotencyKey');
    expect(functions).toContain("billingRpc('get_firm_billing_defaults'");
    expect(functions).toContain("setResponseHeader('Cache-Control', 'private, no-store')");
  });

  it('connects the Billing workspace to firm defaults and stored invoice breakdowns', () => {
    expect(workspace).toContain('Create invoice');
    expect(workspace).toContain('getFirmBillingDefaults');
    expect(workspace).toContain('getFirmInvoiceItems');
    expect(workspace).toContain('invoiceItems');
    expect(workspace).toContain('Create draft invoice');
    expect(workspace).toContain('Confirm and issue invoice');
    expect(workspace).toContain('It does not email the client or process a payment.');
    expect(workspace).toContain('selectedInvoiceItemsQuery.data.map');
    expect(workspace).toContain("invalidateQueries({ queryKey: ['firm', firmId, 'invoices'] })");
  });
});
