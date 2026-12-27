import { contractMap } from "./contract-map";
import { clauseReview } from "./clause-review";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { analyseSources, reviewWindow } from "./comparison";
import { coverageForMatter } from "./indexed.server";
import { describeEvidence } from "./metadata";
import type { RetrievedMatterPassage } from "./contracts";

const snapshot = z.object({
  more: z.boolean(),
  parts: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string().min(1),
        version: z.uuid(),
        generation: z.uuid(),
        version_number: z.number().int().positive(),
        ordinal: z.number().int().positive(),
        page_number: z.number().int().positive().nullable(),
        claims: z
          .array(
            z.object({
              subject: z.string().min(1).nullable(),
              predicate: z.string().min(1),
              object: z.string().min(1),
              quote: z.string().min(1),
            }),
          )
          .optional(),
        is_ocr: z.boolean(),
        body: z.string().min(1).max(1200),
      }),
    )
    .max(1024),
});
type Scope = { firmId: string; matterId: string };
type Row = { section: string; label: string; quote: string; sourceId: string };
export function buildIntelligence(scope: Scope, raw: unknown) {
  const { more, parts } = snapshot.parse(raw);
  const sources: Record<
    string,
    { label: string; version: string; generation: string; ordinal: number; ocr: boolean }
  > = {};
  const files = new Map<string, { version: string; name: string; count: number; scans: number }>();
  const generations = new Map<string, string>();
  const passages = parts.map((part, i): RetrievedMatterPassage => {
    if (generations.has(part.id) && generations.get(part.id) !== part.generation)
      throw Error("Mixed index generations");
    generations.set(part.id, part.generation);
    const sourceId = "E" + (i + 1);
    const name = part.name + " · v" + part.version_number;
    const heading =
      (part.page_number ? "Page " + part.page_number + " · " : "") + "excerpt " + part.ordinal;
    sources[sourceId] = {
      label: name + " · " + heading,
      version: part.version,
      generation: part.generation,
      ordinal: part.ordinal,
      ocr: part.is_ocr,
    };
    const file = files.get(part.id) ?? { version: part.version, name, count: 0, scans: 0 };
    if (file.version !== part.version) throw Error("Mixed revisions");
    file.count++;
    if (part.is_ocr) file.scans++;
    files.set(part.id, file);
    return {
      ...scope,
      content: part.body,
      source: {
        sourceId,
        documentId: part.id,
        documentName: name,
        documentVersionId: part.version,
        chunkId: part.generation + "/" + part.ordinal,
        pageStart: part.page_number,
        pageEnd: part.page_number,
        heading,
        ocr: part.is_ocr,
      },
    };
  });
  const rows: Row[] = [];
  const seen = new Set<string>();
  const add = (section: string, label: string, quote: string, sourceId: string) => {
    const key = JSON.stringify([section, label, quote, sources[sourceId]?.version]);
    if (!seen.has(key)) {
      seen.add(key);
      rows.push({ section, label, quote, sourceId });
    }
  };
  // Never use OCR to corroborate another record automatically.
  const analysis = analyseSources(passages.filter((p) => !p.source.ocr));
  for (const issue of analysis.identityIssues)
    for (const e of issue.entries)
      add("Review", "Check identity · " + issue.label, e.quote, e.sourceId);
  for (const issue of analysis.sequenceIssues)
    for (const e of issue.entries)
      add("Review", issue.reason + " · " + issue.label, e.quote, e.sourceId);
  for (const g of analysis.comparisons)
    for (const e of g.entries)
      add(
        g.conflict ? "Review" : "Matching accounts",
        g.kind + " · " + g.label,
        e.quote,
        e.sourceId,
      );
  for (const e of analysis.timeline) {
    add("Chronology", e.disputed ? "Disputed" : "Recorded", e.quote, e.sourceId);
  }
  for (const c of analysis.singleSource) add("Checks", c.check, c.quote, c.sourceId);
  for (const [index, p] of passages.entries()) {
    const id = p.source.sourceId;
    if (p.source.ocr) {
      add("OCR review", "Check original page", p.content.slice(0, 300), id);
      continue;
    }
    const claims = parts[index]!.claims;
    // Old snapshots can still supply labelled lines during a rolling upgrade.
    if (claims)
      for (const claim of claims) {
        if (!p.content.split(/[\r\n]+/).some((line) => line.trim() === claim.quote))
          throw Error("Missing claim source");
        if (claim.subject !== null) {
          const link = [claim.subject, claim.predicate, claim.object].join(" ");
          if (claim.quote !== link && claim.quote !== link + ".") throw Error("Mismatched link");
          add("Relationships", claim.predicate, claim.quote, id);
        }
      }
    const fields = claims
      ? claims.filter((c) => c.subject === null).map((c) => ({ role: c.predicate, quote: c.quote }))
      : Array.from(
          p.content.matchAll(
            /^[ \t]*(witness(?: statement of)?|officer|informant|accused|defendant|complainant|solicitor|charge|allegation|exhibit|location|evidence|disclosure required|outstanding disclosure)[ \t]*[:–-][ \t]*([^\r\n]{1,240})[ \t]*$/gim,
          ),
          (m) => ({ role: m[1]!.toLowerCase(), quote: m[0].trim() }),
        );
    for (const { role, quote } of fields) {
      const section = /charge|allegation/.test(role)
        ? "Charges and allegations"
        : /exhibit|location|evidence/.test(role)
          ? "Evidence"
          : role.includes("disclosure")
            ? "Disclosure"
            : "People";
      add(/hearing date|invoice number/.test(role) ? "Document details" : section, role, quote, id);
    }
    for (const field of describeEvidence(p)?.fields ?? [])
      add("Document details", field.label, field.quote, id);
  }
  // Share the response budget across sections so a long chronology cannot hide review leads.
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const group = groups.get(r.section) ?? [];
    group.push(r);
    groups.set(r.section, group);
  }
  const sections = [...groups].map(([section, items]) => ({
    section,
    count: items.length,
    items: items.slice(0, 100),
  }));
  const visible = new Set(sections.flatMap((s) => s.items.map((i) => i.sourceId)));
  const contract = clauseReview(passages);
  const links = contractMap(passages);
  for (const finding of links.contractFindings)
    for (const r of finding.records) visible.add(r.sourceId);
  for (const c of contract.clauses) visible.add(c.sourceId);
  const window = reviewWindow(analysis.accounts);
  for (const a of window.accounts) for (const c of a.citations) visible.add(c.sourceId);
  return {
    ...window,
    ...contract,
    ...links,
    files: [...files.values()],
    excerptCount: parts.length,
    more,
    sections,
    sources: Object.fromEntries(Object.entries(sources).filter(([id]) => visible.has(id))),
  };
}

type Client = SupabaseClient<Database>;
export async function intelligence(client: Client, scope: Scope, signal: AbortSignal) {
  if (
    process.env["LEGALOS_AI_TEST_FIRM"] !== scope.firmId ||
    process.env["LEGALOS_HOSTED_INDEX"] !== "1"
  )
    throw Error("Unavailable");
  const args = { _firm: scope.firmId, _matter: scope.matterId };
  const coverage = await coverageForMatter(client, scope.firmId, scope.matterId, signal);
  // Keep generated types untouched until the next schema refresh.
  type Api = Database & {
    public: { Functions: { ai_matter_snapshot: { Args: typeof args; Returns: unknown } } };
  };
  const { data, error } = await (client as unknown as SupabaseClient<Api>)
    .rpc("ai_matter_snapshot", args)
    .abortSignal(signal);
  if (error) throw Error("Unavailable");
  const summary = buildIntelligence(scope, data);
  const check = await client
    .rpc("record_matter_ai_access", {
      ...args,
      _versions: summary.files.map((f) => f.version),
      _phase: "return",
    })
    .abortSignal(signal);
  if (check.error || !check.data) throw Error("Unavailable");
  return { ...summary, coverage };
}
