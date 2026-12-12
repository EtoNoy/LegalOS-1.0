import { createFileRoute } from '@tanstack/react-router';
import { LiveRecords } from '@/components/legalos/live-records';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/communications')({
  head: () => pageHead('Communications', 'Sample correspondence and the foundation for connected firm email.'),
  component: () => <LiveRecords kind="communications" title="Communications"/>,
});
