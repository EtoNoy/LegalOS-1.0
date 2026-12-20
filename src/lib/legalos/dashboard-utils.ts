/** Returns open matters that have no incomplete task, preserving the supplied matter order. */
export function findMattersWithoutNextAction<T extends { id: string }>(
  matters: T[],
  matterIdsWithOpenTasks: Iterable<string>,
): T[] {
  const mattersWithTasks = new Set(matterIdsWithOpenTasks);
  return matters.filter(matter => !mattersWithTasks.has(matter.id));
}


/** Uses the selected workspace timezone for a natural daily greeting. */
export function getDailyGreeting(date: Date, timeZone?: string): 'Good morning' | 'Good afternoon' | 'Good evening' {
  let hour = date.getHours();
  if (timeZone) {
    try {
      const hourPart = new Intl.DateTimeFormat('en-AU', { timeZone, hour: '2-digit', hourCycle: 'h23' })
        .formatToParts(date).find(part => part.type === 'hour')?.value;
      if (hourPart) hour = Number(hourPart);
    } catch {
      // An invalid saved timezone should not prevent the dashboard from rendering.
    }
  }
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
