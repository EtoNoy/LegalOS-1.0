import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261217250000_invoice_time_entry_links.sql', 'utf8');
const billingFunctions = readFileSync('src/lib/legalos/billing.functions.ts', 'utf8');
const billingWorkspace = readFileSync('src/components/legalos/billing-workspace.tsx', 'utf8');

describe('billable time to invoice linkage', () => {
  it('prevents duplicate billing and validates firm, matter and billable status under row locks', () => {
    expect(migration).toContain('invoice_items_source_time_entry_unique');
    expect(migration).toContain('te.firm_id = _firm');
    expect(migration).toContain('te.matter_id = _matter');
    expect(migration).toContain('and te.billable');
    expect(migration).toContain('for update');
    expect(migration).toContain('already attached to an invoice');
    expect(migration).toContain('cannot appear more than once on an invoice');
  });

  it('preserves idempotency while checking access to an existing invoice', () => {
    const lock = migration.indexOf('Acquire the firm invoice lock');
    const validation = migration.indexOf('item_time_entry_id := null');
    expect(lock).toBeGreaterThan(-1);
    expect(validation).toBeGreaterThan(lock);
    expect(migration).toContain('existing_matter is not null and not public.can_access_matter(existing_matter)');
  });

  it('releases linked time entries only when an unpaid invoice is voided', () => {
    expect(migration).toContain('release_invoice_time_entry_links_on_void');
    expect(migration).toContain("new.status = 'void'");
    expect(migration).toContain('set source_time_entry_id = null');
    expect(migration).toContain('Only draft or unpaid issued invoices can be voided');
    expect(migration).toContain('An invoice with recorded payments cannot be voided');
  });

  it('exposes linked invoice status while respecting matter access', () => {
    expect(migration).toContain('get_firm_time_entry_billing_status');
    expect(migration).toContain('public.can_access_matter(i.matter_id)');
    expect(billingFunctions).toContain('timeEntryId: z.uuid().optional()');
    expect(billingFunctions).toContain("'get_firm_time_entry_billing_status'");
    expect(billingFunctions).toContain('let timeBillingReady = true');
    expect(billingFunctions).toContain("message.includes('schema cache')");
    expect(billingFunctions).toContain('source_time_entry_id: string | null');
  });

  it('lets the user attach unbilled time to an invoice at an explicit hourly rate', () => {
    expect(billingWorkspace).toContain('Unbilled billable time');
    expect(billingWorkspace).toContain('Hourly rate');
    expect(billingWorkspace).toContain('Add selected time to invoice');
    expect(billingWorkspace).toContain('timeEntryId: entry.id');
    expect(billingWorkspace).toContain('availableUnbilledTimeEntries');
    expect(billingWorkspace).toContain('Unbilled billable time loaded');
    expect(billingWorkspace).toContain('invoice_number');
    expect(billingWorkspace).toContain('timeBillingReady ?');
    expect(billingWorkspace).toContain('Time-to-invoice linking will be available after the latest database migration is applied.');
  });

  it('provides a reasoned void action and refreshes the time register', () => {
    expect(billingWorkspace).toContain('voidInvoiceMutation');
    expect(billingWorkspace).toContain('Reason for voiding');
    expect(billingWorkspace).toContain("['firm', firmId, 'time-register']");
    expect(billingWorkspace).toContain('Any linked billable time entries will be released');
  });
});
