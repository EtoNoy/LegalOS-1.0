import { useEffect, useState } from "react";
import { getTaskCountWindow } from "@/lib/legalos/task-utils";

// Align local deadline labels with minute boundaries. Fetch fresh pages on
// a change of local day, without polling every loaded page every minute.
export function useTaskClock(zone?: string) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: number | undefined;
    function tick() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const time = Date.now();
      setNow(time);
      timer = window.setTimeout(tick, 60000 - (time % 60000));
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, []);
  return { now, todayStart: getTaskCountWindow(new Date(now), zone).todayStart };
}
