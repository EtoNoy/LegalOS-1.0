import type { RetrievedMatterPassage } from "./contracts";
type RecordLine = { sourceId: string; quote: string; version: string };
type Clause = RecordLine & { number: string; order: number; action: string };
type Definition = RecordLine & { term: string; meaning: string };
const key = (text: string) => text.trim().normalize("NFC").replace(/\s+/g, " ").toLowerCase();
const numberPattern = /^(?:clause\s+)?(\d+(?:\.\d+){0,6})[.)]?\s+(.+)$/i;
const definitionPattern =
  /^[“"]?([A-Z][\p{L}\d -]{0,65}?)[”"]?\s+(?:means|has the meaning|is defined as)\s+(.+)$/u;
function terms(line: string) {
  return Array.from(line.matchAll(/[“"]([A-Z][\p{L}\d -]{0,65})[”"]/gu), (m) => m[1]!);
}
export function contractMap(passages: RetrievedMatterPassage[]) {
  const docs = new Map<string, { anchors: Set<string>; lines: RecordLine[]; seen: Set<string> }>();
  for (const { source, content } of passages) {
    const version = source.documentVersionId;
    if (source.ocr || !version) continue;
    const doc = docs.get(version) ?? {
      anchors: new Set<string>(),
      lines: [],
      seen: new Set<string>(),
    };
    docs.set(version, doc);
    for (const raw of content.split(/[\r\n]+/)) {
      const quote = raw.trim();
      if (!quote || doc.seen.has(quote)) continue;
      doc.seen.add(quote);
      const header =
        /^(?:agreement|contract)\s+(?:id|reference|number|no\.?)\s*[:#-]?\s*([a-z0-9][a-z0-9_/-]{0,59})$/i.exec(
          quote,
        );
      if (header && /\d/.test(header[1]!)) doc.anchors.add(header[1]!.toUpperCase());
      doc.lines.push({ sourceId: source.sourceId, quote, version });
    }
  }
  const groups = new Map<
    string,
    {
      label: string;
      ambiguous: boolean;
      clauses: Clause[];
      definitions: Definition[];
      uses: RecordLine[];
    }
  >();
  for (const [version, doc] of docs) {
    const anchor = doc.anchors.size === 1 ? [...doc.anchors][0] : undefined;
    const id = anchor ? "agreement/" + anchor : "version/" + version;
    const group = groups.get(id) ?? {
      label: anchor ? "Agreement " + anchor : "Single document · " + doc.lines[0]?.sourceId,
      ambiguous: doc.anchors.size > 1,
      clauses: [] as Clause[],
      definitions: [] as Definition[],
      uses: [] as RecordLine[],
    };
    groups.set(id, group);
    for (const line of doc.lines) {
      const amendment =
        /^amendment\s+#?(\d{1,6})\s*[:–-]\s*clause\s+(\d+(?:\.\d+){0,6})\s+(?:is\s+)?(replaced|deleted|amended|inserted)\b/i.exec(
          line.quote,
        );
      const numbered = numberPattern.exec(line.quote);
      const definition = definitionPattern.exec(numbered?.[2] ?? line.quote);
      if (amendment)
        group.clauses.push({
          ...line,
          number: amendment[2]!,
          order: Number(amendment[1]),
          action: amendment[3]!.toLowerCase(),
        });
      else if (numbered)
        group.clauses.push({ ...line, number: numbered[1]!, order: 0, action: "original" });
      if (definition)
        group.definitions.push({ ...line, term: definition[1]!, meaning: definition[2]! });
      else group.uses.push(line);
    }
  }
  const findings: {
    label: string;
    title: string;
    checks: string[];
    records: RecordLine[];
    count: number;
  }[] = [];
  const emit = (label: string, title: string, checks: string[], records: RecordLine[]) => {
    findings.push({ label, title, checks, records: records.slice(0, 12), count: records.length });
  };
  for (const g of groups.values()) {
    const byNumber = new Map<string, Clause[]>(),
      defs = new Map<string, Definition[]>(),
      uses = new Map<string, RecordLine[]>();
    for (const clause of g.clauses) {
      const rows = byNumber.get(clause.number) ?? [];
      rows.push(clause);
      byNumber.set(clause.number, rows);
    }
    for (const d of g.definitions) {
      const k = key(d.term);
      const rows = defs.get(k) ?? [];
      rows.push(d);
      defs.set(k, rows);
    }
    // Track quoted uses and exact capitalised defined phrases without
    // running a regular expression per definition against every line.
    const firstWords = new Map<string, string[]>();
    for (const [term, defsForTerm] of defs) {
      const name = defsForTerm[0]!.term;
      const first = name.split(" ")[0]!;
      const choices = firstWords.get(first) ?? [];
      choices.push(term);
      firstWords.set(first, choices);
    }
    const dependencies = new Map<string, Set<string>>();
    for (const line of [...g.uses, ...g.definitions]) {
      const defined = "meaning" in line ? (line as Definition) : null;
      const body = defined?.meaning ?? line.quote;
      const matched = new Set(terms(body).map(key));
      for (const m of body.matchAll(/[\p{L}\d-]+/gu)) {
        for (const term of firstWords.get(m[0]) ?? []) {
          const name = defs.get(term)![0]!.term;
          if (
            body.startsWith(name, m.index) &&
            !/[\p{L}\d-]/u.test(body.charAt(m.index + name.length))
          )
            matched.add(term);
        }
      }
      if (defined) {
        const k = key(defined.term);
        const linked = dependencies.get(k) ?? new Set<string>();
        for (const term of matched) linked.add(term);
        dependencies.set(k, linked);
      }
      for (const term of matched) {
        const rows = uses.get(term) ?? [];
        rows.push(line);
        uses.set(term, rows);
      }
    }
    if (g.ambiguous) {
      const rows = [...g.clauses, ...g.definitions];
      if (rows.length)
        emit(
          g.label,
          "Multiple agreement references",
          ["Separate these agreements before comparing terms."],
          rows,
        );
      continue;
    }
    for (const [number, rows] of byNumber) {
      if (!rows.some((c) => c.action !== "original")) continue;
      rows.sort((a, b) => a.order - b.order);
      const checks = new Set<string>();
      if (!rows.some((c) => c.action === "original") && rows[0]?.action !== "inserted")
        checks.add("Original clause not located.");
      let deleted = false;
      const orders = new Map<number, string>();
      for (const c of rows) {
        if (orders.has(c.order) && orders.get(c.order) !== key(c.quote))
          checks.add("Different wording at the same sequence number.");
        if (deleted && c.action !== "inserted")
          checks.add("Later change follows a deletion. Check reinstatement.");
        deleted = c.action === "deleted";
        orders.set(c.order, key(c.quote));
      }
      emit(
        g.label,
        "Clause " + number + " · amendment chain",
        [
          ...checks,
          "Confirm execution, effective dates and precedence. Number order alone cannot establish the operative wording.",
        ],
        rows,
      );
    }
    for (const term of new Set([...defs.keys(), ...uses.keys()])) {
      if (!defs.size && !g.clauses.length && !g.label.startsWith("Agreement ")) continue;
      const definitions = defs.get(term) ?? [],
        references = uses.get(term) ?? [];
      const checks = [];
      if (!definitions.length)
        checks.push(
          "Quoted term without a located definition. Check schedules and incorporated documents.",
        );
      if (new Set(definitions.map((d) => key(d.meaning))).size > 1)
        checks.push("Definitions differ. Check scope and effective version.");
      if (!references.length) checks.push("No matching use found in the reviewed text.");
      for (const other of dependencies.get(term) ?? []) {
        if (dependencies.get(other)?.has(term))
          checks.push(
            "Check circular definition with " + (defs.get(other)?.[0]?.term ?? other) + ".",
          );
      }
      emit(g.label, definitions[0]?.term ?? term, checks, [...definitions, ...references]);
    }
    if (
      g.definitions.length ||
      g.clauses.some((c) => c.order > 0) ||
      g.label.startsWith("Agreement ")
    ) {
      for (const row of [...g.uses, ...g.definitions]) {
        const refs = Array.from(
          row.quote.matchAll(/\bclause\s+(\d+(?:\.\d+){0,6})\b/gi),
          (m) => m[1]!,
        );
        for (const ref of new Set(refs))
          if (!byNumber.has(ref))
            emit(
              g.label,
              "Clause " + ref,
              ["Referenced clause not located in these excerpts."],
              [row],
            );
      }
    }
  }
  findings.sort((a, b) => Number(!!b.checks.length) - Number(!!a.checks.length));
  return { contractFindings: findings.slice(0, 80), contractFindingCount: findings.length };
}
export type ContractFinding = ReturnType<typeof contractMap>["contractFindings"][number];
