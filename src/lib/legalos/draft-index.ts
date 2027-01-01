import type { Node } from "@tiptap/pm/model";

const patterns = [
  ["Cases", /\[(?:18|19|20)\d{2}\][ \t]+[A-Z][A-Z0-9]{1,12}[ \t]+\d{1,6}\b/g],
  [
    "Legislation",
    /\b(?:[A-Z][A-Za-z'’()-]*[ \t]+){1,8}(?:Act|Regulation|Regulations|Rules)[ \t]+(?:18|19|20)\d{2}(?:[ \t]+\((?:Cth|NSW|Vic|Qld|SA|WA|Tas|ACT|NT)\))?/g,
  ],
  ["Provisions", /\b(?:s|ss|section|sections|reg|cl|rule)[ \t]+\d+[a-z]*(?:\([a-z0-9]+\))*/gi],
  [
    "Exhibits",
    /\b(?:exhibit|annexure|attachment|schedule)[ \t]+["“']?[A-Z\d]{1,6}(?:[-.]\d+)*\b["”']?/gi,
  ],
  ["Pinpoints", /\b(?:at|para|paragraph)[ \t]+(?:\[\d+\]|\d+\b)/gi],
] as const;
export function indexReferences(doc: Node) {
  const refs: { kind: string; text: string; from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textBetween(0, node.content.size, "", "\n");
    for (const [kind, pattern] of patterns) {
      for (const match of text.matchAll(pattern)) {
        const from = pos + 1 + match.index!;
        refs.push({ kind, text: match[0], from, to: from + match[0].length });
      }
    }
    return false;
  });
  return refs.sort((a, b) => a.from - b.from);
}
export function accessChecks(doc: Node) {
  const issues: { text: string; pos: number; block: boolean }[] = [];
  let last = 0;
  doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const level = node.attrs["level"];
      if (!node.textContent.trim())
        issues.push({ text: "Empty heading", pos: pos + 1, block: false });
      if (level > last + 1)
        issues.push({
          text: "Skipped heading level before " + node.textContent.slice(0, 60),
          pos: pos + 1,
          block: false,
        });
      last = level;
    }
    if (
      node.type.name === "image" &&
      (!node.attrs["alt"]?.trim() ||
        /^(Imported picture)$|\.(?:png|jpe?g)$/i.test(node.attrs["alt"]))
    )
      issues.push({ text: "Check picture description", pos, block: true });
    if (node.type.name === "table" && node.firstChild?.firstChild?.type.name !== "tableHeader")
      issues.push({ text: "Table without a header row", pos, block: true });
  });
  return issues;
}
