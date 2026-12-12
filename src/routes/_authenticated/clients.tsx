import { createFileRoute } from '@tanstack/react-router';
import { CrmWorkspace } from '@/components/legalos/crm-workspace';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/clients')({
  head: () => pageHead('Clients & CRM', 'Manage clients, enquiries and relationships across your firm.'),
  component: CrmWorkspace,
});
