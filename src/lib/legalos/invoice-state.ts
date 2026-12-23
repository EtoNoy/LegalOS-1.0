type Invoice = { status: string; due_on: string | null; amount_cents: number };

export function invoiceState(invoice: Invoice, paid: number, today: string) {
  const settled = invoice.status === 'paid' || (invoice.amount_cents > 0 && paid >= invoice.amount_cents);
  const partial = paid > 0 || invoice.status === 'partially_paid';
  const overdue = !settled && !['void', 'draft'].includes(invoice.status)
    && !!invoice.due_on && invoice.due_on < today && invoice.amount_cents > paid;
  const label = invoice.status === 'void' ? 'Void' : invoice.status === 'draft' ? 'Draft'
    : settled ? 'Paid' : partial ? 'Partially paid' : overdue ? 'Overdue'
    : invoice.status === 'sent' ? 'Awaiting payment' : invoice.status.replaceAll('_', ' ');
  return {
    label: overdue && partial ? 'Partially paid · Overdue' : label,
    overdue,
    matches: (filter: string) => filter === 'all' || (filter === 'overdue' && overdue)
      || label.toLowerCase().replaceAll(' ', '_') === filter,
  };
}

export function totalsReady(queries: { isSuccess: boolean; isFetching: boolean }[]) {
  return queries.length > 0 && queries.every(query => query.isSuccess && !query.isFetching);
}
