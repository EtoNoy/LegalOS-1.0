import { createFileRoute } from '@tanstack/react-router';
import { CommunicationsWorkspace } from '@/components/legalos/communications-workspace';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/communications')({
  head: () => pageHead('Communications', 'Firm-wide client correspondence and activity history.'),
  component: CommunicationsWorkspace,
});
