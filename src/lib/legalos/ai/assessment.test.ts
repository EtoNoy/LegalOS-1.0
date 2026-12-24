import { it, expect } from "vitest";
import { rank } from "./extraction";
import { analyseSources } from "./comparison";
import { assessedText, evidenceScope, evidenceReport } from "./assessment";
function excerpts(...texts: string[]) {
  return rank(
    texts.map((text, i) => ({
      file: {
        firmId: "f",
        matterId: "m",
        documentId: "d" + i,
        versionId: "v" + i,
        filename: "file.txt",
        name: "Statement " + i,
      },
      lines: [text],
    })),
    "interview hearing",
  );
}

function invoiceExcerpts(...texts: string[]) {
  return rank(
    texts.map((text, i) => ({
      file: {
        firmId: "f",
        matterId: "m",
        documentId: "invoice-d" + i,
        versionId: "invoice-v" + i,
        filename: "invoice.txt",
        name: "Invoice record " + i,
      },
      lines: [text],
    })),
    "invoice",
  );
}
it("separates different named events and reconciles competing venues", () => {
  const hits = excerpts(
    "Interview with Casey took place in Parramatta on 12 May 2026.",
    "Interview with CASEY was held at PARRAMATTA on 12 May 2026.",
    "Interview with Casey occurred in Sydney on 12 May 2026.",
    "Interview with Alex occurred in Perth on 12 May 2026.",
  );
  const analysis = analyseSources(hits);
  expect(analysis.comparisons).toHaveLength(1);
  expect(analysis.comparisons[0]?.entries).toHaveLength(3);
  expect(analysis.timeline.filter((t) => t.disputed)).toHaveLength(2);
  expect(analysis.timeline.find((t) => t.support.length)?.support).toHaveLength(1);
  const report = evidenceReport("Title", "Where?", hits, analysis, null);
  expect(report).toContain("Resolve locations");
  expect(report).toContain("DISPUTED");
  expect(report).toContain("Statement 3");
});
it("compares numbered interview dates only for the same identifier and valid dates", () => {
  const hits = excerpts(
    "Interview #2 occurred on 12 May 2026.",
    "Interview 2 was held on 11 May 2026.",
    "Interview 2 occurred on 31 April 2026.",
    "Interview 3 occurred on 12 May 2026.",
  );
  const analysis = analyseSources(hits);
  expect(analysis.comparisons).toHaveLength(1);
  expect(analysis.timeline).toHaveLength(3);
  expect(analysis.timeline[0]?.quote).toContain("11 May");
});
it("never treats repeated passages or two chunks of one document as independent", () => {
  const hits = excerpts("Casey attended the hearing.", "CASEY  attended the hearing.");
  expect(evidenceScope(hits).duplicates).toEqual([["S1", "S2"]]);
  const assess = () => assessedText("Assessment", ["S1", "S2"], hits);
  expect(assess).toThrow();
  hits[1]!.content = "Another hearing";
  hits[1]!.source.documentId = hits[0]!.source.documentId;
  expect(assess).toThrow();
});
it("keeps potential disagreements separate across people and dates", () => {
  const hits = excerpts(
    "Casey Jones was absent from the hearing on 12 May 2026.",
    "Casey Jones attended the hearing on 13 May 2026.",
    "Alex attended the hearing on 12 May 2026.",
  );
  expect(analyseSources(hits).comparisons).toEqual([]);
});

it("keeps single-account limitations in the assessment and briefing even when omitted by the model", () => {
  const hits = excerpts(
    "Interview with Casey occurred at Parramatta on 12 May 2026.",
    "Casey arrived for interview.",
  );
  const assessment = assessedText("The records mention Casey.", ["S1", "S2"], hits);
  expect(assessment).toContain("Arrival alone");
  const analysis = analyseSources(hits);
  expect(analysis.singleSource).toHaveLength(1);
  expect(evidenceReport("Title", "Where?", hits, analysis, null)).toContain("Arrival alone");
});

it("distinguishes a direct attendance denial from an uncertain attribution", () => {
  const positive = "Casey Jones attended the hearing on 12 May 2026";
  const denial = "Casey Jones did not attend the hearing on 12 May 2026";
  const analysis = analyseSources(
    excerpts(
      positive + ".",
      denial + ".",
      "It is unclear whether Casey Jones attended the hearing on 12 May 2026.",
    ),
  );
  expect(analysis.comparisons).toHaveLength(1);
  const group = analysis.comparisons[0]!;
  expect(group.conflict).toBe(true);
  expect(group.entries.map((e) => e.quote).sort()).toEqual([positive, denial].sort());
  expect(new Set(group.entries.map((e) => e.sourceId)).size).toBe(2);
});

it("does not convert uncertain, quoted or negated venue statements into recorded locations", () => {
  const statement = "the interview with Casey was held in Sydney on 12 May 2026";
  const analysis = analyseSources(
    excerpts(
      "It is unclear whether " + statement + ".",
      "Alex disputed that " + statement + ".",
      "“" + statement + ".”",
      "The interview with Casey was held in not Sydney on 12 May 2026.",
      "The interview with Casey was held in Parramatta on 12 May 2026.",
    ),
  );
  expect(analysis.comparisons).toEqual([]);
  expect(analysis.timeline.map((t) => t.quote)).toEqual([
    "interview with Casey was held in Parramatta on 12 May 2026",
  ]);
});

it("excludes uncertain interview dates without obscuring different interview numbers", () => {
  const first = "Interview #2 occurred on 12 May 2026";
  const other = "Interview #3 occurred on 13 May 2026";
  const hits = excerpts(
    first + ".",
    "It is unclear whether interview #2 occurred on 13 May 2026.",
    other + ".",
  );
  const analysis = analyseSources(hits);
  expect(analysis.comparisons).toEqual([]);
  expect(analysis.timeline.map((t) => t.quote)).toEqual([first, other]);
  expect(analysis.timeline[0]?.sourceId).toBe(
    hits.find((p) => p.content === first + ".")?.source.sourceId,
  );
  expect(analysis.singleSource).toHaveLength(2);
});

it.each([
  "It is unclear whether the interview began at 16:00 on 12 May 2026.",
  "Casey denies that the interview ended at 07:00 on 12 May 2026.",
  "Interview ended at 07:00 on 12 May 2026?",
  "“Interview began at 09:00 on 12 May 2026.”",
  "The interview began at 09:00 on 12 May 2026, according to an unverified note.",
  "The interview began at 09:00 on 12 May 2026 or 13 May 2026.",
  "The interview began at 09:00 on 12 May 2026 (unconfirmed).",
  "It is unclear whether\nthe interview began at 16:00 on 12 May 2026.",
  "The interview began at 09:00 on 12 May 2026...",
])("does not create conflicts, false support or inversions from %s", (text) => {
  const start = "The interview began at 09:00 on 12 May 2026.";
  const end = "The interview ended at 10:00 on 12 May 2026.";
  const direct = excerpts(start, end);
  const candidate = excerpts(text)[0]!;
  const suspect = {
    ...candidate,
    source: { ...candidate.source, sourceId: "S3", documentId: "uncertain" },
  };
  const result = analyseSources([...direct, suspect]);
  expect(result).toEqual(analyseSources(direct));
  expect(result.timeline).toHaveLength(2);
});

it("retains direct conflicting times, dates and exact quotes in multi-sentence records", () => {
  const a = "Hearing started at 10:15 on 12 May 2026";
  const b = "hearing commenced at 11:00 am on 12 May 2026";
  const hits = excerpts(
    "File note. " + a + ". Interview 2 took place on 1 May 2026.",
    "The " + b + ". Interview #2 was held on 2 May 2026.",
  );
  const analysis = analyseSources(hits);
  expect(analysis.comparisons).toHaveLength(2);
  expect(analysis.comparisons.every((g) => g.conflict)).toBe(true);
  expect(
    analysis.comparisons
      .find((g) => g.kind === "times")
      ?.entries.map((e) => e.quote)
      .sort(),
  ).toEqual([a, b].sort());
});

it.each([
  "Interview 2 took place on 12 May 2026?",
  "Alex disputed that interview #2 occurred on 12 May 2026.",
  "Interview #2 was held on 12 May 2026, possibly later.",
  "‘Interview #2 occurred on 12 May 2026.’",
  "Interview #2 occurred on 12 May 2026\naccording to an unverified account.",
])(
  "keeps qualified interview dates out of derived claims but preserves raw evidence: %s",
  (text) => {
    const hits = excerpts(text);
    const analysis = analyseSources(hits);
    expect(analysis.timeline).toEqual([]);
    expect(analysis.singleSource).toEqual([]);
    expect(evidenceReport("Case", "When?", hits, analysis, null)).toContain("12 May 2026");
  },
);


it("filters attendance questions and trailing qualifications but preserves direct denials and source IDs", () => {
  const positive = "Casey Jones attended the hearing on 12 May 2026";
  const denial = "Casey Jones did not attend the hearing on 12 May 2026";
  const hits = excerpts(
    "File note. " + positive + ".",
    denial + ".",
    positive + ", according to an unverified account.",
    positive + "?",
    "Did Casey Jones attend the hearing on 12 May 2026?",
    "It is unclear whether Casey Jones attended the hearing on 12 May 2026.",
    positive + ", although the attendance record remains disputed.",
  );
  const analysis = analyseSources(hits);
  const group = analysis.comparisons.find((item) => item.kind === "attendance");
  expect(group?.conflict).toBe(true);
  expect(group?.entries.map((entry) => entry.quote).sort()).toEqual([positive, denial].sort());
  for (const entry of group?.entries ?? []) {
    expect(hits.find((hit) => hit.content.includes(entry.quote))?.source.sourceId).toBe(entry.sourceId);
  }
  expect(analysis.singleSource).toEqual([]);
});

it("compares only direct invoice totals and due dates, retaining source quotes", () => {
  const totalA = "Invoice INV-204 total was AUD $1,250.00";
  const totalB = "Invoice #INV-204 amount is A$1,500.00";
  const dueA = "Invoice INV-204 due on 14 May 2026";
  const dueB = "Invoice #INV-204 due on 15 May 2026";
  const hits = invoiceExcerpts(
    totalA + ".",
    totalB + ".",
    dueA + ".",
    dueB + ".",
    "Invoice INV-204 total was AUD $2,000.00, subject to approval.",
    "“Invoice INV-204 amount is A$3,000.00.”",
    "Invoice INV-204 due on 16 May 2026, subject to extension.",
    "Invoice INV-204 due on 17 May 2026?",
  );
  const analysis = analyseSources(hits);
  expect(analysis.comparisons.map((item) => item.kind).sort()).toEqual(["due dates", "totals"]);
  expect(analysis.comparisons.every((item) => item.conflict && item.entries.length === 2)).toBe(true);
  expect(analysis.singleSource).toEqual([]);
  for (const group of analysis.comparisons) {
    for (const entry of group.entries) {
      expect(hits.find((hit) => hit.content.includes(entry.quote))?.source.sourceId).toBe(entry.sourceId);
    }
  }
});
