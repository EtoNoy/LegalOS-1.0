import { createFileRoute } from '@tanstack/react-router';
import { LiveRecords } from '@/components/legalos/live-records';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/documents')({
  head: () => pageHead('Documents', 'Review document categories, matter associations and client requests.'),
  component: () => <LiveRecords kind="documents" title="Documents"/>,
});
