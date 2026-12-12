import { createFileRoute } from '@tanstack/react-router';
import { DocumentsWorkspace } from '@/components/legalos/documents-workspace';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/documents')({
  head: () => pageHead('Documents', 'Organise firm documents into folders and client files.'),
  component: DocumentsWorkspace,
});
