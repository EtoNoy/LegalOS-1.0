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
