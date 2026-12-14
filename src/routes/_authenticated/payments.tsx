import { createFileRoute } from '@tanstack/react-router';
import { BillingWorkspace } from '@/components/legalos/billing-workspace';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/payments')({
  head: () => pageHead('Billing', 'Review invoices, incoming payments and outstanding balances.'),
  component: BillingWorkspace,
});
