import { expect, it } from "vitest";
import { contractMap } from "./contract-map";
import { findBundle } from "./bundle-search";
import { analyseBundle } from "./bundle-analysis";
function passage(content: string, id = "1", ocr = false) {
  return {
    firmId: "firm",
    matterId: "matter",
    content,
    source: {
      documentId: id,
      documentVersionId: id,
      sourceId: "E" + id,
      documentName: "Agreement",
      chunkId: id,
      heading: null,
      pageStart: 1,
      pageEnd: 1,
      ocr,
    },
  };
}
it("orders explicit amendments across files and detects competing terms, missing references and deleted clauses", () => {
  const header = "Agreement ID: A-92\n";
  const result = contractMap([
    passage(header + "Amendment 3: Clause 4.1 is replaced with “Payment Day” per clause 9.", "3"),
    passage(header + "4.1 Pay on “Payment Day”.\n“Payment Day” means Monday."),
    passage(header + "Amendment 2: Clause 4.1 is deleted.\n“Payment Day” means Friday.", "2"),
    passage("Agreement ID: B-92\n4.1 Different agreement.", "4"),
    passage(header + "Amendment 5: Clause 4.1 is deleted.", "5", true),
  ]).contractFindings;
  const item = result.find((f) => f.title.startsWith("Clause 4.1"))!;
  expect(item.records.map((r) => r.sourceId)).toEqual(["E1", "E2", "E3"]);
  expect(item.checks.join()).toContain("reinstatement");
  expect(result.find((f) => f.title === "Payment Day")?.checks.join()).toContain(
    "Definitions differ",
  );
  expect(result.find((f) => f.title === "Clause 9")).toBeDefined();
});
it("separates unlabelled versions and flags missing originals", () => {
  const result = contractMap([
    passage("4.1 An original."),
    passage('Amendment 1: Clause 4.1 amended to refer to "New Date".', "2"),
  ]);
  expect(result.contractFindings[0]?.records).toHaveLength(1);
  expect(result.contractFindings[0]?.checks.join()).toContain("Original clause not located");
  expect(
    result.contractFindings.some((f) => f.checks.join().includes("without a located definition")),
  ).toBe(true);
});
it("withholds links across ambiguous agreement references", () => {
  const result = contractMap([
    passage("Contract ID: 22\nContract ID: 33\nAmendment 2: Clause 2 amended."),
  ]);
  expect(result.contractFindings.map((f) => f.title)).toEqual(["Multiple agreement references"]);
});
it("detects rival amendments at the same sequence number", () => {
  const result = contractMap([
    passage("Amendment 1: Clause 5 deleted.\nAmendment 1: Clause 5 replaced."),
  ]);
  expect(result.contractFindings[0]?.checks.join()).toContain("same sequence number");
});
it("searches through page 8000, ranks whole tokens, discloses gaps and compares distant notices", () => {
  const pages = Array<string>(8000).fill("Original file note.");
  pages[0] = "Notice N7 sent on 4 May 2026.";
  pages[2776] = "";
  pages[3999] = "Notice N7 received on 7 May 2026.";
  pages[7999] = "Notice N7 received on 2 May 2026. Ref AB900.";
  expect(findBundle(pages, "what is AB900", false, 0).hits[0]?.page).toBe(8000);
  expect(findBundle(pages, "ab90", false, 0).count).toBe(0);
  expect(findBundle(pages, "notice n7", true, 0).hits.map((h) => h.page)).toEqual([1, 4000, 8000]);
  expect(findBundle(pages, "file", false, 20).hits[0]?.page).toBe(22);
  const analysis = analyseBundle(pages);
  expect(analysis.skipped).toEqual([]);
  expect(analysis.report).toContain("Receipt precedes dispatch");
  expect(analysis.report).toContain("2777");
  expect(analysis.report).toContain("[P8000]");
  expect(analysis.accounts.filter((a) => a.disputed)).toHaveLength(2);
});
it("labels analysis exclusions separately from text-search coverage", () => {
  const pages = ["Notice N7 dispatched on 4 May 2026." + " ".repeat(20001)];
  expect(analyseBundle(pages).skipped).toEqual([1]);
  expect(findBundle(pages, "N7", false, 0).count).toBe(1);
});
it("tracks capitalised uses, reciprocal definitions and missing incorporated clauses", () => {
  const r = contractMap([
    passage(
      "“Service Day” means a Business Day.\n“Business Day” means a Service Day under clause 7.\nDeliver on the Service Day.\nNot a Service Daylight.",
    ),
  ]);
  const service = r.contractFindings.find((f) => f.title === "Service Day")!;
  expect(service.checks.join()).toContain("circular definition");
  expect(service.records).toHaveLength(3);
  expect(r.contractFindings.some((f) => f.title === "Clause 7")).toBe(true);
});
