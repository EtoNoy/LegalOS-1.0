import { createContext, useContext } from 'react';
import { DEFAULT_ZONE } from '@/lib/legalos/scheduling';

export const ScheduleZoneContext = createContext(DEFAULT_ZONE);
export const useScheduleZone = () => useContext(ScheduleZoneContext);
