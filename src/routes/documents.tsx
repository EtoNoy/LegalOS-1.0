import { createFileRoute } from '@tanstack/react-router';
import { DocumentsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/documents')({
  head: () => pageHead('Documents', 'Review document categories, matter associations and client requests.'),
  component: DocumentsPage,
});
