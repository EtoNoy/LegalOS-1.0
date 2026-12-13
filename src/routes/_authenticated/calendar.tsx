import { createFileRoute } from '@tanstack/react-router';
import { FirmCalendar } from '@/components/legalos/firm-calendar';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/calendar')({
  head: () => pageHead('Calendar', 'Live firm task deadlines and upcoming work.'),
  component: FirmCalendar,
});
