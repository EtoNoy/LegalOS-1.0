// Offline synthetic regression benchmark. No provider requests or client data.
import assert from "node:assert/strict";
import { verifyFindings } from "../../src/lib/legalos/ai/grounding";
import { rank } from "../../src/lib/legalos/ai/extraction";

const corpus = [
  "The custody log records Casey arriving at Parramatta at noon.",
  "The interview recording began at 13:30 on 12 May 2026.",
  "The exhibit register lists the seized blue backpack.",
  "The officer requested the outstanding station CCTV footage.",
  "The witness described a red sedan at the intersection.",
  "The bail order specifies a reporting condition on Tuesdays.",
  "The forensic laboratory report records an inconclusive result.",
  "The hearing notice lists the Sydney Local Court.",
  "The defence solicitor requested telephone location records.",
  "The transcript notes a request for legal assistance.",
];
const files = corpus.map((text, i) => ({
  file: {
    firmId: "synthetic",
    matterId: "training",
    documentId: String(i),
    versionId: "v" + i,
    name: "Document " + i,
    filename: "brief.txt",
  },
  lines: [text],
}));
const queries = [
  "custody log",
  "interview recording",
  "seized backpack",
  "station CCTV",
  "red sedan",
  "reporting condition",
  "forensic laboratory",
  "hearing notice",
  "telephone location",
  "legal assistance",
];
let retrieved = 0,
  accepted = 0,
  rejected = 0;
const evidence = corpus.slice(0, 8).map((content, i) => ({ id: "S" + (i + 1), content }));
for (const [i, q] of queries.entries()) {
  const hits = rank(files, q);
  if (hits.slice(0, 3).some((h) => h.source.documentId === String(i))) retrieved++;
}
for (const [i, e] of evidence.entries()) {
  const finding = {
    kind: "record",
    statement: "Synthetic account",
    quote: e.content,
    sourceId: e.id,
  };
  if (verifyFindings({ findings: [finding] }, evidence).citedSourceIds[0] === e.id) accepted++;
  for (const invalid of [
    { quote: "Invented allegation" },
    { sourceId: evidence[(i + 1) % evidence.length]!.id },
    { sourceId: "S99" },
  ]) {
    try {
      verifyFindings({ findings: [{ ...finding, ...invalid }] }, evidence);
    } catch {
      rejected++;
    }
  }
}
console.log({
  topThreeRetrieval: retrieved + "/" + queries.length,
  validQuotes: accepted + "/" + evidence.length,
  rejectedInvalid: rejected + "/" + 3 * evidence.length,
});
assert.equal(retrieved, queries.length);
assert.equal(accepted, evidence.length);
assert.equal(rejected, 3 * evidence.length);
