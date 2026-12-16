/** Returns open matters that have no incomplete task, preserving the supplied matter order. */
export function findMattersWithoutNextAction<T extends { id: string }>(
  matters: T[],
  matterIdsWithOpenTasks: Iterable<string>,
): T[] {
  const mattersWithTasks = new Set(matterIdsWithOpenTasks);
  return matters.filter(matter => !mattersWithTasks.has(matter.id));
}
