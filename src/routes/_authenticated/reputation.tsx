import { createFileRoute } from '@tanstack/react-router';
import { ReputationPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/reputation')({
  head: () => pageHead('Reputation & Reviews', 'Review sample client feedback and planned reputation connections.'),
  component: ReputationPage,
});
