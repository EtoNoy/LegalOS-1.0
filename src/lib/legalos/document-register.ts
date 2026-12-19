import { z } from "zod";
import type { DocumentDateRange } from "./document-utils";

export const registerFilters = z
  .object({
    quickView: z.enum([
      "all",
      "review",
      "final",
      "archived",
      "uncategorised",
      "no-matter",
      "needs-filing",
      "unfiled",
      "missing-client",
      "orphaned-matter",
      "no-file",
    ]),
    filingScope: z.enum(["all", "client", "matter", "unlinked"]),
    folderId: z.union([z.uuid(), z.literal("")]),
    matterId: z.union([z.uuid(), z.literal("")]),
    clientId: z.union([z.uuid(), z.enum(["all", "unassigned"])]),
    status: z.string().max(100),
    category: z.string().max(300),
    categoryGroup: z.string().max(300),
    days: z.enum(["all", "7", "30", "90"]),
  })
  .strict();

export function registerDays(recent: boolean, range: DocumentDateRange): DocumentDateRange {
  return recent && range !== "7" ? "30" : range;
}

const count = z.number().int().nonnegative();
export const registerCounts = z.object({
  all: count,
  recent: count,
  review: count,
  final: count,
  archived: count,
  uncategorised: count,
  noMatter: count,
  needsFiling: count,
  unfiled: count,
  noFile: count,
  missingClient: count,
  orphanedMatter: count,
  categories: z.record(z.string(), count).nullable(),
  folders: z.record(z.uuid(), count).nullable(),
});

export function categoryCounts(entries: Record<string, number> | null | undefined) {
  if (!entries) return null;
  const counts = new Map<string, number>();
  for (const [name, amount] of Object.entries(entries)) {
    const label = name.replaceAll("_", " ").toLowerCase();
    counts.set(label, (counts.get(label) ?? 0) + amount);
  }
  return counts;
}
