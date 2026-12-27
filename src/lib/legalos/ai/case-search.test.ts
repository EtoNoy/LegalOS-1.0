import { it, expect } from "vitest";
import { caseSearch, pageFocus } from "./case-search";
import { verifyFindings } from "./grounding";
import { rank } from "./extraction";

it("bounds page ranges and discloses incomplete requests", () => {
  expect(pageFocus("pages 7997–8000")).toEqual({
    pages: [7997, 7998, 7999, 8000],
    overflow: false,
  });
  expect(pageFocus("page 8001").overflow).toBe(true);
  expect(pageFocus("pages 1 through 8000")).toEqual({ pages: [1, 2, 3, 4], overflow: true });
  expect(pageFocus("pp. 1, 4,000 and 8,000")).toEqual({ pages: [1, 4000, 8000], overflow: false });
});
it("balances separate references, deduplicates and detects concurrent reindexing", async () => {
  const hit = rank(
    [
      {
        file: {
          firmId: "f",
          matterId: "m",
          documentId: "d",
          versionId: "v",
          name: "test",
          filename: "case.pdf",
        },
        lines: ["Witness evidence"],
      },
    ],
    "witness",
  )[0]!;
  const question = "Compare INV-77 and INV-88";
  const result = await caseSearch(question, question, [], async (term) =>
    Array.from({ length: 8 }, (_, n) => ({
      ...hit,
      content: term,
      source: { ...hit.source, chunkId: "g/" + (n === 1 ? "shared" : term + n) },
    })),
  );
  expect(result.passages.slice(0, 3).map((h) => h.content)).toEqual([question, "INV-77", "INV-88"]);
  expect(result.passages).toHaveLength(12);
  expect(result.passages.filter((h) => h.source.chunkId === "g/shared")).toHaveLength(1);
  expect(result.passages.at(-1)?.source.sourceId).toBe("S12");
  await expect(
    caseSearch(question, question, [], async (term) => [
      { ...hit, source: { ...hit.source, chunkId: term + "/1" } },
    ]),
  ).rejects.toThrow("Evidence changed");
});
it("checks quotations for later source IDs", () => {
  const finding = {
    kind: "record",
    quote: "Witness attended",
    sourceId: "S12",
    statement: "Witness attended",
  };
  expect(() =>
    verifyFindings({ findings: [finding] }, [{ id: "S12", content: finding.quote }]),
  ).not.toThrow();
  expect(() =>
    verifyFindings({ findings: [finding] }, [{ id: "S12", content: "Other evidence" }]),
  ).toThrow();
});

it("searches case briefings for chronology, disputes and obligations within the pass budget", async () => {
  const sent: string[] = [];
  await caseSearch("Summarise this case", "Summarise this case", [], async (term) => {
    sent.push(term);
    return [];
  });
  expect(sent).toHaveLength(4);
  expect(sent.join(" ")).toMatch(/chronology.*disputed.*obligations/);
});
