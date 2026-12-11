import { createFileRoute } from '@tanstack/react-router';
import { ClientsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/clients')({
  head: () => pageHead('Clients & CRM', 'Manage your sample client directory, relationships and enquiries.'),
  component: ClientsPage,
});
