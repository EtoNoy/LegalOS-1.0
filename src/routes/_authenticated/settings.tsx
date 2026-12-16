import { createFileRoute } from '@tanstack/react-router';
import { FirmSettings } from '@/components/legalos/firm-settings';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/settings')({
  head: () => pageHead('Settings', 'Configure firm identity, team access, workflows, client experience and security.'),
  component: FirmSettings,
});
