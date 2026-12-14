import { createFileRoute } from '@tanstack/react-router';
import { FirmOverview } from '@/components/legalos/firm-overview';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/')({
  head: () => pageHead('Overview', 'Firm overview and activity.'),
  component: FirmOverview,
});
