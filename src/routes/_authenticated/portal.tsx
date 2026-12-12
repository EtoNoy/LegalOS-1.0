import { createFileRoute } from '@tanstack/react-router';
import { PortalPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/portal')({
  head: () => pageHead('Client Portal', 'Preview the Frontline Lawyers client-facing matter workspace.'),
  component: PortalPage,
});
