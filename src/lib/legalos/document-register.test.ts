import { describe, expect, it } from "vitest";
import { categoryCounts, registerDays, registerCounts, registerFilters } from "./document-register";
import { countDocumentsInFolderTrees } from "./document-utils";

describe("Document register filters and totals", () => {
  it("intersects recently added with the chosen rolling range", () => {
    expect(registerDays(true, "all")).toBe("30");
    expect(registerDays(true, "90")).toBe("30");
    expect(registerDays(true, "7")).toBe("7");
    expect(registerDays(false, "90")).toBe("90");
  });
  it("accepts scoped saved views and rejects unsupported filters", () => {
    const filters = {
      quickView: "missing-client",
      clientId: "unassigned",
      matterId: "",
      folderId: "",
      filingScope: "matter",
      status: "all",
      category: "all",
      categoryGroup: "All documents",
      days: "all",
    };
    expect(registerFilters.parse(filters)).toEqual(filters);
    for (const invalid of [
      { folderId: "bad" },
      { quickView: "ignored" },
      { days: "999" },
      { arbitrary: true },
    ]) {
      expect(registerFilters.safeParse({ ...filters, ...invalid }).success).toBe(false);
    }
    expect(registerCounts.safeParse({ all: 0 }).success).toBe(false);
  });
  it("combines category variants and distinguishes missing counts from zero", () => {
    expect(categoryCounts(null)).toBeNull();
    expect(
      categoryCounts({ court_documents: 40, "Court documents": 11 })?.get("court documents"),
    ).toBe(51);
  });
  it("rolls up weighted direct counts without expanding one row per document", () => {
    const folders = [
      { id: "a", parent_id: null },
      { id: "b", parent_id: "a" },
      { id: "c", parent_id: "b" },
    ].map((f) => ({ ...f, scope: "firm", matter_id: null, client_id: null }));
    const counts = countDocumentsInFolderTrees(folders, [
      { folder_id: "a", count: 5 },
      { folder_id: "c", count: 10001 },
    ]);
    expect([...counts.values()]).toEqual([10006, 10001, 10001]);
  });
});
