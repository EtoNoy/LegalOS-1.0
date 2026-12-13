import { createFileRoute } from '@tanstack/react-router';
import { MatterDirectoryWorkspace } from '@/components/legalos/matter-directory-workspace';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/matters')({
  head: () => pageHead('Matters', 'Review matter status, client relationships, responsible staff and open the related client workspace.'),
  component: MatterDirectoryWorkspace,
});
