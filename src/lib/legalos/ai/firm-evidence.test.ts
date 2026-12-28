import { it, expect } from "vitest";
import {
  matchClues,
  currentEvidence,
  evidenceCue,
  evidenceTerms,
  rankEvidence,
} from "./firm-evidence";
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
it("retains denials and reversed accounts without guessing identities", () => {
  const q = "gf hitting her bf about their child";
  const reversed = { body: "Boyfriend hit his girlfriend over their child." };
  const direct = { body: "The boyfriend was struck by his girlfriend over their child." };
  const denied = { body: "Girlfriend did not hit her boyfriend over their child." };
  expect(rankEvidence(q, [reversed, direct, denied])).toEqual([direct, denied, reversed]);
  expect(evidenceCue(q, denied.body)).toContain("negation");
  expect(evidenceCue(q, reversed.body)).toContain("Reversed");
  expect(evidenceCue(q, direct.body + reversed.body)).toContain("Both");
  expect(evidenceCue(q, "His partner slapped him.")).toBe("");
  expect(evidenceCue("Find an invoice", direct.body)).toBe("");
});
it("discards revoked, moved and superseded excerpts after lookup", () => {
  const hit = { id: "doc", version: "v2", matter_id: "m" };
  const rows = [
    hit,
    { ...hit, id: "hidden" },
    { ...hit, version: "v1" },
    { ...hit, matter_id: "old" },
  ];
  expect(currentEvidence(rows, [])).toEqual([]);
  expect(currentEvidence(rows, [{ id: "doc", current_version_id: "v2", matter_id: "m" }])).toEqual([
    hit,
  ]);
});

it("prioritises precise references and quoted wording over related concepts", () => {
  const q = 'Was invoice INV-72 paid for the "urgent conference"?';
  const exact = { body: "Remittance INV–72 for urgent   conference." };
  const other = { body: "Invoice INV-720 was paid." };
  expect(rankEvidence(q, [other, exact])).toEqual([exact, other]);
  expect(matchClues(q, other.body)).not.toContain("Reference");
  expect(matchClues(q, exact.body)).toEqual(["Quoted wording", "Reference", "Payment"]);
});

it("explains retrieval across related legal wording without claiming facts", () => {
  const q = "Find the lease variation about the termination deadline";
  expect(matchClues(q, "Tenancy addendum on cancellation expiry.")).toEqual([
    "Tenancy",
    "Deadline",
    "Amendments",
    "Termination",
  ]);
  expect(
    matchClues("Where was the child picked up at handover?", "The daughter was collected."),
  ).toEqual(["Children", "Handover"]);
  expect(evidenceTerms(q).terms).toContain("amendment");
});
