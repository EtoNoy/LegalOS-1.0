import { it, expect } from "vitest";
import { firmReview, type FirmHit } from "./firm-review";
function hit(id: string, time: string, matter = "one", ocr = false): FirmHit {
  return {
    id,
    name: id + ".txt",
    matter_id: matter,
    matter: "Same title",
    is_ocr: ocr,
    ordinal: 1,
    version: id,
    version_number: 1,
    page_number: 2,
    body: "The interview began at " + time + " on 12 May.",
  };
}
it("keeps disagreements and source positions inside the right matter", () => {
  const rows = firmReview("firm", "interview", [
    hit("a", "09:00"),
    hit("b", "11:15", "two"),
    hit("c", "10:00"),
  ]);
  expect(rows).toHaveLength(2);
  expect(rows[0]?.flags).toBeGreaterThan(0);
  expect(
    rows[0]?.evidence.filter((a) => a.disputed).flatMap((a) => a.citations.map((c) => c.sourceId)),
  ).toEqual(["0", "2"]);
  expect(rows[1]?.evidence.every((a) => !a.disputed)).toBe(true);
});
it("excludes OCR, and does not count identical excerpts as independent support", () => {
  const [group] = firmReview("firm", "interview", [
    hit("a", "09:00"),
    hit("b", "11:15", "one", true),
    hit("c", "09:00"),
  ]);
  expect(group?.ocr).toBe(1);
  expect(group?.evidence[0]?.distinct).toBe(1);
  expect(group?.evidence.some((a) => a.disputed)).toBe(false);
});
it("labels reversed roles and counts matches once per document", () => {
  const row = { ...hit("a", "12:00"), body: "The boyfriend hit his girlfriend at handover." };
  const [group] = firmReview("firm", "girlfriend hit boyfriend", [row, { ...row, ordinal: 2 }]);
  expect(group?.roleChecks[0]?.cue).toContain("Reversed roles");
  expect(group?.clues.find((c) => c.label === "Relationship")?.count).toBe(1);
});
it("prefers quoted wording, retains original citation and reports absent clue types", () => {
  const groups = firmReview("firm", 'girlfriend hit boyfriend "blue folder"', [
    { ...hit("a", "09:00"), body: "Girlfriend hit boyfriend" },
    { ...hit("b", "12:00", "two"), body: "Blue folder" },
  ]);
  expect(groups[0]?.best.index).toBe(1);
  expect(groups[0]?.missingClues).toContain("Relationship");
  expect(groups[1]?.missingClues).toContain("Quoted wording");
});
