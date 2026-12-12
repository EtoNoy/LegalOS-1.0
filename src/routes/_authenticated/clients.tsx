import { createFileRoute } from '@tanstack/react-router';
import { LiveRecords } from '@/components/legalos/live-records';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/clients')({
  head: () => pageHead('Clients & CRM', 'Manage your sample client directory, relationships and enquiries.'),
  component: () => <LiveRecords kind="clients" title="Clients & CRM"/>,
});
