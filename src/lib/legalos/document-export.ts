import { z } from "zod";
import { buildDocumentCsv, compareDocumentDates } from "./document-utils";
import { registerFilters } from "./document-register";

export const exportLimit = 1000;
export const exportRequest = z
  .object({
    firmId: z.uuid(),
    filters: registerFilters,
    search: z.string().trim().max(100),
    sortBy: z.enum(["newest", "oldest", "size", "name", "status", "category", "client", "matter"]),
    expected: z.number().int().positive().max(exportLimit),
  })
  .strict();
const text = z.string().nullable();
const row = z
  .object({
    id: z.uuid(),
    name: z.string(),
    status: z.string(),
    description: text,
    category: text,
    tags: z.array(z.string()).nullable(),
    folder: text,
    client_name: text,
    matter_title: text,
    matter_reference: text,
    created_at: z.iso.datetime({ offset: true }),
    file_size: z.number().int().nonnegative().nullable(),
  })
  .strict();

export function registerCsv(
  payload: unknown,
  expected: number,
  sort: z.infer<typeof exportRequest>["sortBy"],
) {
  const rows = z.array(row).min(1).max(exportLimit).parse(payload);
  if (expected !== rows.length || new Set(rows.map((record) => record.id)).size !== expected) {
    throw new Error("Register changed");
  }
  const pretty = (value: string) =>
    value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  const category = (value: string | null) =>
    value?.trim() ? pretty(value.trim()) : "Uncategorised";
  rows.sort((a, b) => {
    const byName = () => a.name.localeCompare(b.name);
    switch (sort) {
      case "name":
        return byName();
      case "category":
        return category(a.category).localeCompare(category(b.category)) || byName();
      case "status":
        return a.status.localeCompare(b.status) || byName();
      case "client":
        return (
          (a.client_name ?? "General firm filing").localeCompare(
            b.client_name ?? "General firm filing",
          ) || byName()
        );
      case "matter":
        return (
          (a.matter_title ?? "No matter linked").localeCompare(
            b.matter_title ?? "No matter linked",
          ) || byName()
        );
      case "size":
        return (a.file_size ?? Infinity) - (b.file_size ?? Infinity) || byName();
      case "oldest":
        return compareDocumentDates(a.created_at, b.created_at, "asc");
      default:
        return compareDocumentDates(a.created_at, b.created_at, "desc");
    }
  });
  return buildDocumentCsv(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? "",
      tags: (r.tags ?? []).join(", "),
      folder: r.folder ?? "",
      category: category(r.category),
      status: pretty(r.status),
      client: r.client_name ?? "",
      matter: r.matter_title ?? "",
      matterReference: r.matter_reference ?? "",
      fileSize: r.file_size === null ? "" : String(r.file_size),
      createdAt: r.created_at,
    })),
  );
}
