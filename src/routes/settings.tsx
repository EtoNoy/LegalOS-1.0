import { createFileRoute } from '@tanstack/react-router';
import { SettingsPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/settings')({
  head: () => pageHead('Settings', 'Review the foundation for firm branding, staff and application preferences.'),
  component: SettingsPage,
});
