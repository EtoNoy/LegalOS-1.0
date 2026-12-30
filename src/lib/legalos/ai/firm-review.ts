import type { z } from "zod";
import { analyseSources } from "./comparison";
import { evidenceCue, matchClues, type evidenceRows } from "./firm-evidence";

export type FirmHit = z.infer<typeof evidenceRows>[number];

// Compare only within one matter. The position in the original result set
// doubles as a stable citation when the user changes the visible filters.
export function firmReview(firmId: string, question: string, hits: FirmHit[]) {
  const groups = new Map<string, number[]>();
  hits.forEach((hit, index) => {
    const group = groups.get(hit.matter_id) ?? [];
    group.push(index);
    groups.set(hit.matter_id, group);
  });
  const requested = matchClues(question, question);
  return [...groups]
    .map(([id, indexes]) => {
      const rows = indexes.map((i) => hits[i]!);
      const first = rows[0]!;
      const documents = new Set(rows.map((row) => row.id)).size;
      const clues = new Map<string, Set<string>>();
      const roleChecks: { index: number; cue: string }[] = [];
      let best = { index: indexes[0]!, exact: 0, count: 0 };
      const passages = rows.map((row, j) => {
        const index = indexes[j]!;
        const cue = evidenceCue(question, row.body);
        if (cue) roleChecks.push({ index, cue });
        const labels = matchClues(question, row.body);
        const exact = labels.filter((l) => l === "Quoted wording" || l === "Reference").length;
        if (exact > best.exact || (exact === best.exact && labels.length > best.count)) {
          best = { index, exact, count: labels.length };
        }
        for (const label of labels) {
          const docs = clues.get(label) ?? new Set<string>();
          docs.add(row.id);
          clues.set(label, docs);
        }
        return {
          firmId,
          matterId: id,
          content: row.body,
          source: {
            sourceId: String(index),
            documentId: row.id,
            documentVersionId: row.version,
            chunkId: row.version + "/" + row.ordinal,
            documentName: row.name,
            pageStart: row.page_number,
            pageEnd: row.page_number,
            heading: null,
            ocr: row.is_ocr,
          },
        };
      });
      const { accounts, identityIssues } = analyseSources(passages);
      const evidence = accounts.map((account) => ({
        ...account,
        documents: new Set(account.citations.map((c) => hits[Number(c.sourceId)]!.id)).size,
      }));
      const concerns = evidence.filter((a) => a.disputed || a.warnings.length > 0 || a.missing);
      const flags =
        new Set(concerns.map((a) => a.kind + "/" + a.label)).size + identityIssues.length;
      return {
        id,
        title: first.matter,
        best,
        missingClues: requested.filter((l) => !clues.has(l)),
        documents,
        firstIndex: indexes[0]!,
        ocr: rows.filter((h) => h.is_ocr).length,
        clues: [...clues].map(([label, docs]) => ({ label, count: docs.size })),
        roleChecks,
        evidence,
        identityIssues,
        flags,
      };
    })
    .sort((a, b) => b.best.exact - a.best.exact || b.best.count - a.best.count);
}
