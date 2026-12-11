import { createFileRoute } from '@tanstack/react-router';
import { MattersPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/matters')({
  head: () => pageHead('Matters', 'Review matter status, responsible staff and important dates.'),
  component: MattersPage,
});
