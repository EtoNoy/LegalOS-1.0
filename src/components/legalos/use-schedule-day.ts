import { useEffect, useState } from "react";
import { civilDayWindow, dateKeyAt } from "@/lib/legalos/scheduling";
import { useScheduleZone } from "./schedule-zone";

// A civil day may be 23 or 25 hours. Re-evaluate on resume as background
// browsers can suspend timers past the scheduled boundary.
export function useScheduleDay() {
  const zone = useScheduleZone();
  const [instant, setInstant] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      const now = new Date();
      setInstant(now);
      const { tomorrowStart } = civilDayWindow(now, zone);
      timer = window.setTimeout(sync, Math.max(1, tomorrowStart.getTime() - now.getTime()));
    }
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", sync);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [zone]);
  return dateKeyAt(instant, zone);
}
