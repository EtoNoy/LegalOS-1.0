import { render, cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { deadlineInstant } from '@/lib/legalos/scheduling';
import { ScheduleZoneContext, useScheduleZone } from './schedule-zone';

afterEach(cleanup);

function Draft({ editing }: { editing: boolean }) {
  const zone = useScheduleZone(editing);
  return <output>{zone} {deadlineInstant('2026-01-10T09:00', zone)}</output>;
}

it('keeps the displayed zone and UTC instant stable through a background preference change', () => {
  const view = (zone: string, editing: boolean) =>
    <ScheduleZoneContext.Provider value={zone}><Draft editing={editing}/></ScheduleZoneContext.Provider>;
  const { rerender } = render(view('Australia/Sydney', false));
  rerender(view('Australia/Sydney', true));
  rerender(view('Australia/Perth', true));
  expect(screen.getByText('Australia/Sydney 2026-01-09T22:00:00.000Z')).toBeTruthy();
  rerender(view('Australia/Perth', false));
  rerender(view('UTC', true));
  expect(screen.getByText('Australia/Perth 2026-01-10T01:00:00.000Z')).toBeTruthy();
});
