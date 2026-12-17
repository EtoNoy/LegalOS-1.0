import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217200000_respect_ethical_walls_in_billing_aggregates.sql'),
  'utf8',
);

describe('billing aggregate matter ethical walls', () => {
  it('filters firm billing summaries to invoices visible through matter access', () => {
    const summary = migration.split('create or replace function public.get_invoice_payment_totals')[0] ?? '';
    expect(summary).toContain('create or replace function public.get_firm_billing_summary');
    expect(summary).toContain('public.can_access_matter(i.matter_id)');
    expect(summary).toContain('from public.invoices i');
    expect(summary).toContain('join visible_invoices i on i.id = p.invoice_id');
  });

  it('filters payment totals through the parent invoice and its matter access', () => {
    const totals = migration.split('create or replace function public.get_invoice_payment_totals')[1] ?? '';
    expect(totals).toContain('join public.invoices i');
    expect(totals).toContain('i.id = p.invoice_id');
    expect(totals).toContain('i.firm_id = p.firm_id');
    expect(totals).toContain('public.can_access_matter(i.matter_id)');
    expect(totals).toContain('p.invoice_id = any(_invoice_ids)');
  });

  it('retains authentication and billing-role checks in both SECURITY DEFINER RPCs', () => {
    expect(migration.match(/^\s*security definer\s*$/gim)?.length).toBe(2);
    expect(migration.match(/if auth\.uid\(\) is null then/gi)?.length).toBe(2);
    expect(migration.match(/public\.has_firm_role\(_firm_id, array\['owner','solicitor'\]::public\.firm_role\[\]\)/g)?.length).toBe(2);
    expect(migration).not.toMatch(/\b(grant|revoke)\b/i);
  });
});

describe('billing payment write ethical wall', () => {
  const paymentWrite = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20261217210000_enforce_matter_access_for_payment_writes.sql'),
    'utf8',
  );

  it('checks matter access inside the SECURITY DEFINER payment RPC', () => {
    expect(paymentWrite).toContain('public.can_access_matter(invoice_row.matter_id)');
    expect(paymentWrite).toContain('You do not have access to this matter invoice.');
    expect(paymentWrite).toContain('for update');
  });

  it('checks access before returning an idempotent replay', () => {
    const accessCheck = paymentWrite.indexOf('public.can_access_matter(invoice_row.matter_id)');
    const replayLookup = paymentWrite.indexOf('select * into existing_payment');
    const replayReturn = paymentWrite.indexOf('return existing_payment.id');
    expect(accessCheck).toBeGreaterThan(-1);
    expect(replayLookup).toBeGreaterThan(accessCheck);
    expect(replayReturn).toBeGreaterThan(replayLookup);
  });

  it('retains the firm-scoped idempotency lock and does not widen RPC grants', () => {
    expect(paymentWrite).toContain('pg_catalog.pg_advisory_xact_lock');
    expect(paymentWrite).toContain('idempotency_key = _idempotency_key');
    expect(paymentWrite).not.toMatch(/\b(grant|revoke)\b/i);
  });
});
