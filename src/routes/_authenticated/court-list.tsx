import { createFileRoute } from '@tanstack/react-router';
import { CourtList } from '@/components/legalos/court-list';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/court-list')({
  head: () => pageHead('Court list', 'Printable list of court dates across the firm.'),
  component: CourtList,
});
