import { createFileRoute } from '@tanstack/react-router';
import { LiveRecords } from '@/components/legalos/live-records';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/payments')({
  head: () => pageHead('Payments', 'Review invoices, outstanding balances and sample payment activity.'),
  component: () => <LiveRecords kind="invoices" title="Payments"/>,
});
