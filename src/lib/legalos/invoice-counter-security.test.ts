import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261217113428_structured_invoice_creation.sql'),
  'utf8',
);

const invoiceFunctionStart = migration.indexOf('create or replace function public.create_firm_invoice(');
const invoiceFunction = migration.slice(invoiceFunctionStart);

describe('Private firm invoice counter security', () => {
  it('keeps invoice counters inaccessible to browser roles', () => {
    expect(migration).toContain('create table public.firm_invoice_counters');
    expect(migration).toContain('alter table public.firm_invoice_counters enable row level security');
    expect(migration).toMatch(
      /revoke all on public\.firm_invoice_counters from public, anon, authenticated;/i,
    );
    expect(migration).toMatch(/grant all on public\.firm_invoice_counters to service_role;/i);
    expect(migration).not.toMatch(/create policy[^;]*on public\.firm_invoice_counters/i);
  });

  it('requires a real authenticated owner or solicitor before invoice counter access', () => {
    expect(invoiceFunctionStart).toBeGreaterThanOrEqual(0);
    expect(invoiceFunction).toContain('actor uuid := auth.uid()');
    expect(invoiceFunction).toContain("if actor is null or not public.has_firm_role(_firm, array['owner','solicitor']::public.firm_role[]) then");
  });

  it('checks matter access and client-to-firm relationships before allocating an invoice number', () => {
    expect(invoiceFunction).toContain('public.can_access_matter(_matter)');
    expect(invoiceFunction).toContain('where c.id = resolved_client and c.firm_id = _firm');
    expect(invoiceFunction.indexOf('public.can_access_matter(_matter)')).toBeLessThan(
      invoiceFunction.indexOf('insert into public.firm_invoice_counters'),
    );
  });

  it('serialises per-firm numbering and returns the existing invoice for a repeated idempotency key', () => {
    expect(invoiceFunction).toContain('perform pg_advisory_xact_lock(hashtextextended(_firm::text, 0))');
    expect(invoiceFunction).toContain('where i.firm_id = _firm and i.creation_key = _idempotency_key');
    expect(invoiceFunction).toContain('if found then return invoice_id; end if');
    expect(invoiceFunction).toContain('select next_number into next_value from public.firm_invoice_counters where firm_id = _firm for update');
  });
});
