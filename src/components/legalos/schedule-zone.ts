import { createContext, useContext, useState } from 'react';
import { DEFAULT_ZONE } from '@/lib/legalos/scheduling';

export const ScheduleZoneContext = createContext(DEFAULT_ZONE);

// A preference refetch (for example, after another device saves Settings)
// must never reinterpret a datetime-local draft in a different time zone.
export function useScheduleZone(holdForDraft = false) {
  const current = useContext(ScheduleZoneContext);
  const [previous, setPrevious] = useState(current);
  if (!holdForDraft && current !== previous) setPrevious(current);
  return holdForDraft ? previous : current;
}
