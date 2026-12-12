import { createFileRoute } from '@tanstack/react-router';
import { LiveRecords } from '@/components/legalos/live-records';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/matters')({
  head: () => pageHead('Matters', 'Review matter status, responsible staff and important dates.'),
  component: () => <LiveRecords kind="matters" title="Matters"/>,
});
