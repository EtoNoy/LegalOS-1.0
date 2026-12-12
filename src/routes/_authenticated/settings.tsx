import { createFileRoute } from '@tanstack/react-router';
import { FirmSettings } from '@/components/legalos/firm-settings';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/settings')({
  head: () => pageHead('Settings', 'Review the foundation for firm branding, staff and application preferences.'),
  component: FirmSettings,
});
