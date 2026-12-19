export type Source = {
  id: string;
  name: string;
  version: number;
  versionId: string;
  size: number;
  hash: string;
};
export type Entry = Source & { label: string; pages: string };
export function checkSelection(entries: Entry[], current: Source[]) {
  if (
    !entries.length ||
    entries.length > 20 ||
    new Set(entries.map((e) => e.id)).size !== entries.length ||
    entries.reduce((sum, e) => sum + e.size, 0) > 32 * 1024 * 1024
  )
    throw Error("Choose up to 20 distinct PDFs totalling 32 MiB or less.");
  for (const e of entries) {
    if (!e.label.trim()) throw Error("Each exhibit needs a title.");
    if (
      !current.some(
        (c) =>
          c.id === e.id &&
          c.name === e.name &&
          c.versionId === e.versionId &&
          c.hash === e.hash &&
          c.size === e.size &&
          c.version === e.version,
      )
    )
      throw Error("A source changed. Reload and review your selection.");
  }
}
export function pageNumbers(input: string, total: number) {
  const result: number[] = [];
  for (const part of (input.trim() || "1-" + total).split(",")) {
    const match = /^\s*([1-9]\d*)(?:\s*-\s*([1-9]\d*))?\s*$/.exec(part);
    const first = Number(match?.[1]),
      last = Number(match?.[2] ?? first);
    if (!match || first <= (result.at(-1) ?? 0) || last < first || last > total)
      throw Error("Use ascending, non-overlapping pages within 1–" + total + ".");
    if (result.length + last - first + 1 > 250) throw Error("Choose at most 250 source pages.");
    for (let n = first; n <= last; n++) result.push(n);
  }
  return result;
}
