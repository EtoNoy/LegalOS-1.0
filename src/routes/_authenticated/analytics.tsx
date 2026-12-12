import { createFileRoute } from '@tanstack/react-router';
import { AnalyticsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/analytics')({
  head: () => pageHead('Analytics', 'Explore sample practice performance, conversion and revenue reports.'),
  component: AnalyticsPage,
});
