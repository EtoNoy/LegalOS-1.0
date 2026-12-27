import { clauseReview } from "./clause-review";
import type { RetrievedMatterPassage as Passage } from "./contracts";
import { analyseSources } from "./comparison";
type Analysis = ReturnType<typeof analyseSources>;
const normalized = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

// Exact reprints do not establish a second account. Different text still
// requires a human check of provenance, authorship and independence.
export function evidenceScope(passages: Passage[]) {
  const byText = new Map<string, string[]>();
  for (const { source, content } of passages) {
    const key = normalized(content);
    byText.set(key, [...(byText.get(key) ?? []), source.sourceId]);
  }
  const documents = new Set(passages.map((p) => p.source.documentId)).size;
  return {
    documents,
    distinct: byText.size,
    duplicates: [...byText.values()].filter((ids) => ids.length > 1),
    multiple: documents > 1 && byText.size > 1,
  };
}

export function assessmentPrompt(prompt: string) {
  return [
    "Prepare a provisional case assessment for a solicitor on this issue.",
    "State what the records agree on first. A record type is not an event location. Only describe a conflict if you can quote incompatible facts about the same event from both records. Where accounts agree, do not speculate about differences.",
    "Compare at least two different documents. Attribute findings to both source IDs. Identify support, weaknesses or alternative explanations, and a specific missing fact or verification step. Do not decide credibility, liability or prospects. Repetition does not establish independence.",
    prompt,
  ].join("\n");
}

export function assessedText(text: string, cited: string[], passages: Passage[]) {
  const selected = passages.filter((p) => cited.includes(p.source.sourceId));
  if (!evidenceScope(selected).multiple) throw Error("Insufficient cited documents");
  const checks = analyseSources(selected).singleSource.slice(0, 3);
  const answer = [
    "Provisional case assessment · " + cited.join(", "),
    text,
    "",
    "Verification before reliance",
    ...checks.map((c) => "[" + c.sourceId + "] " + c.quote + " — " + c.check),
    "Confirm that the accounts are independent and review the full originals for omitted context.",
  ].join("\n");
  if (answer.length > 6000) throw Error("Assessment too long");
  return answer;
}

export function evidenceReport(
  title: string,
  question: string,
  passages: Passage[],
  analysis: Analysis,
  assessment: string | null,
  coverage?: string,
) {
  const scope = evidenceScope(passages);
  const lines = [
    "PRIVATE DRAFT · Evidence briefing",
    title,
    new Date().toISOString(),
    "Issue — " + question,
    scope.documents +
      " documents · " +
      passages.length +
      " retrieved excerpts only. Other records may be missing. Verify all sources before use.",
    "",
    coverage ?? "",
    "Case assessment",
    assessment ?? "No AI assessment included. Review the extracts and unresolved issues below.",
    "",
    "Reconciliation",
  ];
  for (const g of analysis.comparisons) {
    lines.push(
      (g.conflict ? "Potential discrepancy" : "Matching accounts") +
        " · " +
        g.label +
        " · " +
        g.kind,
      ...g.entries.map((e) => "  [" + e.sourceId + "] " + e.quote),
    );
  }
  for (const issue of analysis.identityIssues)
    lines.push(
      "Check identity · " + issue.label,
      "Verify the short name against the original records before attributing these statements.",
      ...issue.entries.map((e) => "  [" + e.sourceId + "] " + e.quote),
    );
  for (const issue of analysis.sequenceIssues)
    lines.push(
      issue.reason + " · " + issue.label,
      ...issue.entries.map((e) => "  [" + e.sourceId + "] " + e.quote),
    );
  if (
    !analysis.identityIssues.length &&
    !analysis.comparisons.length &&
    !analysis.sequenceIssues.length
  )
    lines.push("No comparable claims detected by the rules. Agreement has not been established.");
  for (const a of analysis.accounts.filter((a) => a.disputed || a.warnings.length)) {
    lines.push(
      "Verify · " +
        a.label +
        " · " +
        a.kind +
        " · " +
        a.value +
        " [" +
        a.citations.map((c) => c.sourceId).join(", ") +
        "]",
      a.check,
    );
  }
  for (const a of analysis.accounts.filter((a) => a.missing))
    lines.push(
      "Check " +
        a.label +
        " [" +
        a.citations.map((c) => c.sourceId).join(", ") +
        "] · No matching " +
        a.missing +
        " detected in these excerpts.",
    );
  const contract = clauseReview(passages);
  if (contract.clauseCount)
    lines.push(
      "Contract review leads · verify context and operative version",
      ...contract.clauses
        .slice(0, 10)
        .map(
          (c) => "[" + c.sourceId + "] " + c.quote + " — " + c.topics.map((t) => t.check).join(" "),
        ),
      "Showing " + Math.min(10, contract.clauseCount) + " of " + contract.clauseCount + " matches.",
    );
  for (const ids of scope.duplicates)
    lines.push("Repeated excerpt · " + ids.join(", ") + " · Check common origin.");
  lines.push(
    "",
    "Chronology",
    ...analysis.timeline.map(
      (e) =>
        "[" +
        [e.sourceId, ...e.support].join(", ") +
        "] " +
        e.quote +
        (e.disputed ? " · DISPUTED" : ""),
    ),
  );
  if (!analysis.timeline.length) lines.push("No supported date pattern found.");
  lines.push("", "Review priorities");
  if (analysis.singleSource.length)
    lines.push(
      "Claims matched in just one document by these rules. Other wording may exist.",
      ...analysis.singleSource.map((c) => "[" + c.sourceId + "] " + c.quote + " — " + c.check),
    );
  if (!scope.multiple) lines.push("Seek a separate account or original record.");
  for (const g of analysis.comparisons.filter((g) => g.conflict))
    lines.push("Resolve " + g.kind + " for " + g.label + " against the original records.");
  if (analysis.sequenceIssues.length)
    lines.push("Check event identity, dates and sequence against originals.");
  lines.push(
    "Check authorship and whether matching accounts are independent. Verify OCR and register descriptions against original files.",
    "",
    "Source extracts · unverified document text",
  );
  for (const { source: s, content } of passages)
    lines.push(
      "",
      [
        "[" + s.sourceId + "]",
        s.documentName,
        s.heading,
        s.documentVersionId ?? "Register only",
        s.ocr ? "OCR" : "",
      ]
        .filter(Boolean)
        .join(" · "),
      ...content.split(/\r?\n/).map((line) => "> " + line),
    );
  return lines.join("\n");
}
