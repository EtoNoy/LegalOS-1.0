import { createFileRoute } from '@tanstack/react-router';
import { AnalyticsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/analytics')({
  head: () => pageHead('Analytics', 'Live firm performance, enquiry conversion, workload and collections.'),
  component: AnalyticsPage,
});
