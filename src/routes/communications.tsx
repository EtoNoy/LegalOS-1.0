import { createFileRoute } from '@tanstack/react-router';
import { CommunicationsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/communications')({
  head: () => pageHead('Communications', 'Sample correspondence and the foundation for connected firm email.'),
  component: CommunicationsPage,
});
