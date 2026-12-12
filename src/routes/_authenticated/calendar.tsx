import { createFileRoute } from '@tanstack/react-router';
import { CalendarPage } from '@/components/legalos/departments';
import { pageHead } from '@/lib/legalos/data';

export const Route = createFileRoute('/_authenticated/calendar')({
  head: () => pageHead('Calendar', 'Your practice appointments, consultations and schedule.'),
  component: CalendarPage,
});
