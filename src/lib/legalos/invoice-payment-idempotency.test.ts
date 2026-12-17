import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261216063700_invoice_payment_idempotency.sql'),
  'utf8',
);
const functions = readFileSync(resolve(process.cwd(), 'src/lib/legalos/billing.functions.ts'), 'utf8');
const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/billing-workspace.tsx'), 'utf8');

describe('Invoice payment idempotency', () => {
  it('stores a firm-scoped unique key and serialises matching requests', () => {
    expect(migration).toContain('payments_firm_idempotency_key_unique');
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).toContain('idempotency_key = _idempotency_key');
  });

  it('uses complete database payment aggregates for matter invoice balances', () => {
    const matterWorkspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/client-matter-workspace.tsx'), 'utf8');
    expect(matterWorkspace).toContain("getPaymentTotals({ data: { firmId, invoiceIds } })");
    expect(matterWorkspace).toContain('paidByInvoice.get(invoice.id)');
    expect(matterWorkspace).toContain('paymentTotalsReady && !paymentTotalsQuery.isError && balance > 0');
    expect(matterWorkspace).not.toContain('payments.filter(payment => payment.invoice_id === invoice.id).reduce');
  });

  it('routes matter-workspace payments through the same atomic idempotent RPC', () => {
    const crm = readFileSync(resolve(process.cwd(), 'src/lib/legalos/crm.functions.ts'), 'utf8');
    const matterWorkspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/client-matter-workspace.tsx'), 'utf8');
    expect(crm).toContain("paymentRpc('record_invoice_payment'");
    expect(crm).toContain('_idempotency_key: data.idempotencyKey');
    expect(crm).toContain("data.method === 'card' ? 'card_external' : data.method");
    expect(crm).not.toContain("from('payments').insert");
    expect(matterWorkspace).toContain('paymentRequestKeys.current.get(paymentInvoice)');
    expect(matterWorkspace).toContain('idempotencyKey }');
  });

  it('revokes API access to the legacy non-idempotent payment overload', () => {
    const hardening = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261217133000_revoke_legacy_non_idempotent_payment_rpc.sql'),
      'utf8',
    );
    expect(hardening).toContain('record_invoice_payment(uuid, uuid, bigint, text, date)');
    expect(hardening).toContain('from public, anon, authenticated');
    expect(hardening).toContain('Legacy non-idempotent overload');
  });

  it('returns the original payment for a repeated identical request', () => {
    expect(migration).toContain('return existing_payment.id');
    expect(migration).toContain('already used for different payment details');
  });

  it('keeps the key stable across retries and resets it when payment details change', () => {
    expect(functions).toContain('_idempotency_key: data.idempotencyKey');
    expect(workspace).toContain('paymentRequestKeys.current.get(selected.id) ?? crypto.randomUUID()');
    expect(workspace).toContain('paymentRequestKeys.current.delete(selected.id)');
    expect(workspace).toContain('paymentRequestKeys.current.set(selected.id, idempotencyKey)');
    expect(workspace).toContain('idempotencyKey });');
  });
});
