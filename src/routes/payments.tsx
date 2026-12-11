import { createFileRoute } from '@tanstack/react-router';
import { PaymentsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/payments')({
  head: () => pageHead('Payments', 'Review invoices, outstanding balances and sample payment activity.'),
  component: PaymentsPage,
});
