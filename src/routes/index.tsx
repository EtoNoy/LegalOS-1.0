import { createFileRoute } from '@tanstack/react-router';
import { Overview } from '@/components/legalos/overview';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/')({
  head: () => pageHead('Overview', 'Your Frontline Lawyers practice at a glance: revenue, clients, matters, appointments and outstanding invoices.'),
  component: Overview,
});
