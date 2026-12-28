import { expect, it } from "vitest";
import { describeEvidence } from "./metadata";
import { rank } from "./extraction";
const hit = rank(
  [
    {
      file: {
        firmId: "f",
        matterId: "m",
        documentId: "d",
        versionId: "v",
        name: "Invoice",
        filename: "case.pdf",
      },
      lines: [
        "Witness statement\nReference: TEST-420\nDate: 12 May 2026\nSupreme Court of Victoria",
      ],
    },
  ],
  "statement",
)[0]!;
it("attributes extracted details to the returned passage, independently of the filename", () => {
  const result = describeEvidence(hit)!;
  expect(result.sourceId).toBe(hit.source.sourceId);
  expect(result.fields.map((f) => f.value)).toEqual([
    "witness statement",
    "TEST-420",
    "12 May 2026",
    "Supreme Court of Victoria",
  ]);
  result.fields.forEach((f) => expect(hit.content).toContain(f.quote));
});
it("does not classify descriptions, passing mentions, or guessed citations", () => {
  expect(
    describeEvidence({ ...hit, source: { ...hit.source, documentVersionId: null } }),
  ).toBeNull();
  expect(
    describeEvidence({
      ...hit,
      content: "Discuss the witness statement and invoice. Reference: unavailable",
    }),
  ).toBeNull();
});
