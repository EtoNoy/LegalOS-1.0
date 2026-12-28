import { expect, it } from 'vitest';
import { invoiceState, totalsReady } from './invoice-state';

const invoice = { status: 'partially_paid', amount_cents: 10000, due_on: '2026-01-01' };
it('shows the same invoice in the partial and overdue queues', () => {
  const state = invoiceState(invoice, 4000, '2026-01-03');
  expect(state.matches('overdue')).toBe(true);
  expect(state.matches('partially_paid')).toBe(true);
  expect(state.label).toBe('Partially paid · Overdue');
  expect(invoiceState(invoice, 4000, '2026-01-01').overdue).toBe(false);
  expect(invoiceState(invoice, 10000, '2026-01-03').overdue).toBe(false);
});
it.each(['draft','void','paid'])('never chases %s invoices', status => {
  expect(invoiceState({...invoice,status}, 0, '2026-01-03').matches('overdue')).toBe(false);
});
it('requires every totals page to succeed before exporting', () => {
  const ready = {isSuccess:true,isFetching:false};
  expect(totalsReady([])).toBe(false);
  expect(totalsReady([ready,{...ready,isSuccess:false}])).toBe(false);
  expect(totalsReady([ready,{...ready,isFetching:true}])).toBe(false);
  expect(totalsReady([ready,ready])).toBe(true);
});
