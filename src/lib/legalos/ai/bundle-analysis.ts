import { analyseSources, reviewWindow } from "./comparison";
import type { RetrievedMatterPassage } from "./contracts";

export function analyseBundle(pages: string[]) {
  const passages: RetrievedMatterPassage[] = [];
  const skipped: number[] = [];
  const gaps: number[] = [];
  let anchors = 0;
  for (const [index, text] of pages.entries()) {
    const page = index + 1;
    if (!text) {
      gaps.push(page);
      continue;
    }
    const count =
      text.match(/\b(?:interview|hearing|meeting|trial|invoice|notice|exhibit)\b/gi)?.length ?? 0;
    if (!count) continue;
    if (text.length > 20000 || anchors + count > 25000) {
      skipped.push(page);
      continue;
    }
    anchors += count;
    passages.push({
      firmId: "local",
      matterId: "local",
      content: text,
      source: {
        sourceId: "P" + page,
        documentId: "bundle",
        documentName: "Local PDF",
        documentVersionId: null,
        chunkId: "page" + page,
        pageStart: page,
        pageEnd: page,
        heading: null,
      },
    });
  }
  const analysis = analyseSources(passages);
  const lines = [
    "LOCAL PDF REVIEW · Verify against the original",
    pages.length + " pages · " + (pages.length - gaps.length) + " with extracted text",
    "No text or unreadable pages: " + (gaps.join(", ") || "none detected"),
    "Pages outside analysis limits: " + (skipped.join(", ") || "none"),
    "Rule-based extraction only. A PDF may contain unrelated records. Identical values for one subject retain the first supporting page. Check OCR, dates and identities manually.",
    "",
    "Possible conflicts and sequence checks",
  ];
  for (const issue of analysis.identityIssues)
    lines.push(
      "Identity check · " + issue.label,
      ...issue.entries.map((e) => "[" + e.sourceId + "] " + e.quote),
    );
  for (const issue of analysis.sequenceIssues)
    lines.push(
      issue.reason + " · " + issue.label,
      ...issue.entries.map((e) => "[" + e.sourceId + "] " + e.quote),
    );
  for (const group of analysis.comparisons.filter((c) => c.conflict))
    lines.push(
      group.label + " · " + group.kind,
      ...group.entries.map((e) => "[" + e.sourceId + "] " + e.quote),
    );
  lines.push("", "Recorded accounts and verification questions");
  for (const a of analysis.accounts)
    lines.push(
      [a.date || "Undated", a.label, a.kind, a.value].join(" · "),
      ...a.citations.map((c) => "[" + c.sourceId + "] " + c.quote),
      a.check,
      "",
    );
  return { ...reviewWindow(analysis.accounts), skipped, report: lines.join("\n") };
}
