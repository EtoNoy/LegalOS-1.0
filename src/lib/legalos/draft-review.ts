import type { Node } from "@tiptap/pm/model";
import { reviewed, type Picked } from "./draft-evidence";
import type { GraphPage } from "./ai/graph";
export type SourceRef = Picked["ref"];
export const keyOf = (r: SourceRef) => [r.id, r.version, r.revision].join("/");
export function mergeSources(existing: SourceRef[], added: SourceRef[]) {
  return [...new Map([...existing, ...added].map((r) => [keyOf(r), r])).values()];
}
export async function checkSources(
  refs: SourceRef[],
  load: (offset: number) => Promise<GraphPage>,
) {
  const pages = new Map<number, GraphPage>();
  for (const offset of new Set(refs.map((r) => r.offset))) pages.set(offset, await load(offset));
  return refs.map((ref) => {
    const edge = pages
      .get(ref.offset)
      ?.edges.slice(0, 25)
      .find((e) => e.id === ref.id);
    const fact = edge && reviewed(edge, ref.offset);
    return {
      ref,
      current: fact && keyOf(fact.ref) === keyOf(ref) ? fact : null,
      quote: edge?.claim.quote,
    };
  });
}
export function scanDraft(doc: Node) {
  const findings: { label: string; text: string; from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textBetween(0, node.content.size, "", "\n");
    for (const m of text.matchAll(
      /\[[^\]\n]{1,180}\]|\{\{[^}\n]{1,180}\}\}|\b(?:TBC|TBD|TODO|FIXME|XXX+)\b|\b([a-z]{3,})[ \t]+\1\b/gi,
    )) {
      if (/^\[\d+\]$/.test(m[0])) continue;
      findings.push({
        label: m[1] ? "Repeated word" : "Check placeholder",
        text: m[0],
        from: pos + 1 + m.index,
        to: pos + 1 + m.index + m[0].length,
      });
    }
    return false;
  });
  return findings;
}
export function changedFigures(before: string, after: string) {
  const amounts = (value: string) => new Set(value.match(/(?:\$|£|€)?\d+(?:[.,:/-]\d+)*%?/g) ?? []);
  const a = amounts(before),
    b = amounts(after);
  return { removed: [...a].filter((x) => !b.has(x)), added: [...b].filter((x) => !a.has(x)) };
}

// Only offer a jump when one passage in the reviewed range matches unambiguously.
export function quoteRange(doc: Node, quote: string, start: number, end: number) {
  const matches: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const base = pos + 1;
    const text = node.textBetween(0, node.content.size, "", "\n");
    if (!quote) return false;
    let at = text.indexOf(quote, Math.max(0, start - base));
    while (at >= 0 && base + at + quote.length <= end) {
      matches.push({ from: base + at, to: base + at + quote.length });
      at = text.indexOf(quote, at + 1);
    }
    return false;
  });
  return matches.length === 1 ? matches[0] : undefined;
}
