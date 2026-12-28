import { it, expect } from "vitest";
import { evidenceTerms, rankEvidence } from "./firm-evidence";
it("expands informal clues without inventing an incident", () => {
  const request =
    "I need a file that says a gf hitting her bf my client and it was about their child";
  const plan = evidenceTerms(request);
  expect(plan.prompt).toContain("girlfriend hitting her boyfriend");
  expect(plan.terms).toContain("daughter");
  const match = { body: "His partner slapped him during an argument about their daughter." };
  const other = { body: "He denied hitting his girlfriend." };
  expect(rankEvidence(request, [other, match])).toEqual([match, other]);
  expect(evidenceTerms("Find INV-72").terms).toBe("INV-72");
});
