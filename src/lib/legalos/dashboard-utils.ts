/** Returns open matters that have no incomplete task, preserving the supplied matter order. */
export function findMattersWithoutNextAction<T extends { id: string }>(
  matters: T[],
  matterIdsWithOpenTasks: Iterable<string>,
): T[] {
  const mattersWithTasks = new Set(matterIdsWithOpenTasks);
  return matters.filter(matter => !mattersWithTasks.has(matter.id));
}


/** Uses the browser's local clock for a natural daily greeting. */
export function getDailyGreeting(date: Date): 'Good morning' | 'Good afternoon' | 'Good evening' {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
