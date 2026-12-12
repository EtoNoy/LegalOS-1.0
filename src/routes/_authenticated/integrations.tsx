import { createFileRoute } from '@tanstack/react-router';
import { IntegrationsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/integrations')({
  head: () => pageHead('Integrations', 'The directory of planned LegalOS service connections for your firm.'),
  component: IntegrationsPage,
});
