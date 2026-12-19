import { expect, it } from "vitest";
import { registerCsv } from "./document-export";

const row = {
  id: "114e957e-0fc0-4e01-8208-972b04a0eee8",
  name: "Record Z",
  description: "=1+1",
  category: "court_documents",
  status: "draft",
  folder: "Parent / Child",
  tags: ["alpha", "beta"],
  created_at: "2026-01-01T03:04:05.123456+00:00",
  client_name: "A Client",
  matter_title: "Advice",
  matter_reference: "R-02",
  file_size: null,
};
const other = {
  ...row,
  id: "314e957e-0fc0-4e01-8208-972b04a0eee8",
  name: "Record A",
  status: "final",
  client_name: "Z Client",
  matter_title: "Z Matter",
  file_size: 12,
  category: "affidavit",
  created_at: "2026-02-01T00:00:00Z",
};

it.each(["size", "name", "newest", "category", "oldest", "status", "client", "matter"] as const)(
  "sorts the full CSV by %s and quotes formula-like metadata",
  (sort) => {
    const csv = registerCsv([row, other], 2, sort);
    const first = ["size", "name", "newest", "category"].includes(sort) ? other : row;
    expect(csv.split("\r\n")[1]?.startsWith('"' + first.name + '"')).toBe(true);
    expect(csv).toContain('"Parent / Child","Court Documents","Draft","A Client","Advice","R-02"');
    expect(csv).toContain('"\'=1+1"');
    expect(csv).toContain('"alpha, beta"');
  },
);

it("rejects changing counts, unrecognised fields, duplicates and excessive exports", () => {
  for (const rows of [
    [row],
    [row, row],
    [row, { ...other, storage_path: "secret" }],
    Array(1001).fill(row),
  ]) {
    expect(() => registerCsv(rows, 2, "name")).toThrow();
  }
});
