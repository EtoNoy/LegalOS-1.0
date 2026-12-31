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
      content: n === 1 ? "shared" : term,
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

it.each([
  ["Read page 50", "What about the next two pages?", [51, 52]],
  ["See pages 50—51", "Read the previous 3 pages", [47, 48, 49]],
  ["See page 1", "Compare that page with page 8,000", [1, 8000]],
  ["See page 1", "Compare that page with the next page", [1, 2]],
  ["See page 200", "Read the following pages 17 and 19", [17, 19]],
] as const)("resolves %s followed by %s", async (prior, question, pages) => {
  const lookedUp: string[] = [];
  const plan = await caseSearch(question, question, [prior], async (term) => {
    lookedUp.push(term);
    return [];
  });
  expect(plan.focus).toEqual(pages);
  expect(plan.missing).toEqual(pages);
  expect(lookedUp).toEqual(pages.map((n) => "page " + n));
});

it("continues a bounded page conversation across three prior user turns", async () => {
  const plan = await caseSearch(
    "And the next page?",
    "",
    ["See page 7997", "Read the next page", "What does that page say?"],
    async () => [],
  );
  expect(plan.focus).toEqual([7999]);
});

it.each([
  ["Next page", ["Page 8000"]],
  ["The previous page", ["Page 1"]],
  ["That page", ["Pages 1 and 3"]],
  ["Check the same page", ["Page 17", "Who attended court?"]],
  ["Read the next 5 pages", ["Page 2"]],
  ["The next pages", ["Page 2"]],
  ["Compare those pages with page 7", ["Pages 1–4"]],
  ["Read the next page", []],
] as [string, string[]][])(
  "does not silently broaden an ambiguous question %s",
  async (question, prior) => {
    const plan = await caseSearch(question, question, prior, async () => {
      throw Error("Unexpected lookup");
    });
    expect(plan).toMatchObject({ targeted: true, unresolved: true, passes: 0, passages: [] });
  },
);
it("preserves a late conflicting account across an 8000-page evidence pool", async () => {
  const pages = Array.from({ length: 8000 }, (_, i) => ({
    firmId: "f",
    matterId: "m",
    content:
      i === 7999
        ? "The interview began at 09:45 on 12 May."
        : "The interview began at 09:00 on 12 May.",
    source: {
      sourceId: "S1",
      documentId: i === 7999 ? "register" : "bundle",
      documentVersionId: "v",
      chunkId: "g/" + i,
      documentName: "File",
      pageStart: i + 1,
      pageEnd: i + 1,
      heading: null,
    },
  }));
  let pass = 0;
  const result = await caseSearch("Summarise this case", "summary", [], async () => {
    const first = pass++ * 8;
    return [...pages.slice(first, first + 7), pages[7999]!];
  });
  expect(result.passages).toHaveLength(12);
  expect(result.candidates).toBe(29);
  expect(result.documents).toBe(2);
  expect(result.passages[4]?.source.pageStart).toBe(8000);
  expect(result.breakdown.every((x) => x.refs.includes("S5"))).toBe(true);
  const { analyseSources } = await import("./comparison");
  expect(analyseSources(result.passages).comparisons.some((c) => c.conflict)).toBe(true);
});
it("rejects two bodies claiming the same indexed chunk", async () => {
  const hit = rank(
    [
      {
        file: {
          firmId: "f",
          matterId: "m",
          documentId: "d",
          versionId: "v",
          name: "case.txt",
          filename: "case.txt",
        },
        lines: ["Witness evidence"],
      },
    ],
    "witness",
  )[0]!;
  await expect(
    caseSearch("Compare witness and evidence", "witness", [], async (term) => [
      { ...hit, content: term },
    ]),
  ).rejects.toThrow("Evidence changed");
});

it.each([
  ["Was invoice INV-99 paid?", "INV-99 disputed amount"],
  ["Who hit whom during child handover?", "child handover denied assault"],
  ["When was the interview?", "corrected time"],
  ["Was notice served under the agreement?", "waiver"],
])("searches for counterevidence on %s", async (question, probe) => {
  const result = await caseSearch(question, question, [], async (term) =>
    term.includes(probe)
      ? [
          {
            firmId: "f",
            matterId: "m",
            content: "Independent record",
            source: {
              sourceId: "S8",
              documentId: "d",
              documentVersionId: "v",
              chunkId: "g/1",
              documentName: "Case",
              pageStart: 8000,
              pageEnd: 8000,
              heading: null,
            },
          },
        ]
      : [],
  );
  expect(result.passes).toBeLessThanOrEqual(4);
  expect(result.breakdown.find((row) => row.term.includes(probe))?.refs).toEqual(["S1"]);
  expect(result.passages.map((hit) => hit.content)).toEqual(["Independent record"]);
});

it("keeps physical page searches isolated from issue probes", async () => {
  const result = await caseSearch(
    "Was invoice INV-99 paid on page 50?",
    "payment",
    [],
    async () => [],
  );
  expect(result.breakdown).toEqual([{ term: "page 50", refs: [] }]);
});

it("searches both party orders without assigning roles to ambiguous pronouns", async () => {
  const search = async (question: string) =>
    (await caseSearch(question, question, [], async () => [])).breakdown.map((b) => b.term);
  const terms = await search("gf hitting her bf about their child");
  expect(terms).toContain("boyfriend was struck by girlfriend child handover");
  expect(terms).toContain("girlfriend was struck by boyfriend child handover");
  expect(terms).toHaveLength(4);
  expect((await search("She hit him")).join(" ")).not.toMatch(/boyfriend|girlfriend/);
  expect(await search("gf hitting her bf on page 84")).toEqual(["page 84"]);
});
