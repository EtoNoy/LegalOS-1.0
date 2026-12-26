import { Unzip, UnzipInflate } from "fflate";
import { draftBody, fonts, sizes, type DraftBody } from "./drafts";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const maxWordBytes = 12 * 1024 * 1024;
function stories(bytes: Uint8Array) {
  if (bytes.length > maxWordBytes || bytes[0] !== 80 || bytes[1] !== 75)
    throw Error("Invalid Word file");
  const xml = new Map<string, Element>();
  let count = 0,
    expanded = 0;
  const seen = new Set<string>();
  const zip = new Unzip((file) => {
    const name = file.name;
    if (++count > 2000 || seen.has(name) || /vbaProject|activeX|embeddings\//i.test(name))
      throw Error("Unsupported package");
    seen.add(name);
    if (!["word/document.xml", "word/numbering.xml"].includes(name)) return;
    let text = "";
    const decoder = new TextDecoder("utf-8", { fatal: true });
    file.ondata = (err, data, final) => {
      if (err) throw err;
      expanded += data.length;
      if (expanded > 4000000) throw Error("Document too large");
      text += decoder.decode(data, { stream: !final });
      if (!final) return;
      if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error("Unsafe XML");
      const doc = new DOMParser().parseFromString(text, "application/xml");
      if (doc.querySelector("parsererror") || doc.documentElement.namespaceURI !== ns)
        throw Error("Invalid XML");
      xml.set(name, doc.documentElement);
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 1024)
    zip.push(bytes.subarray(i, i + 1024), i + 1024 >= bytes.length);
  return xml;
}
function children(el: Element | undefined, tag: string) {
  return Array.from(el?.children ?? []).filter((n) => n.namespaceURI === ns && n.localName === tag);
}
const child = (el: Element | undefined, tag: string) => children(el, tag)[0];
const value = (el: Element | undefined, tag: string) => child(el, tag)?.getAttributeNS(ns, "val");
function paragraph(p: Element) {
  const props = child(p, "pPr");
  const heading = /^heading\s*([12])$/i.exec(value(props, "pStyle") ?? "");
  const jc = value(props, "jc");
  const spacing = Number(child(props, "spacing")?.getAttributeNS(ns, "line")) / 240;
  const inset = Number(child(props, "ind")?.getAttributeNS(ns, "left")) / 720;
  const attrs = {
    spacing: [1, 1.15, 1.5, 2].includes(spacing) ? spacing : null,
    inset: [1, 2, 3].includes(inset) ? inset : null,
    textAlign: jc === "both" ? "justify" : jc === "center" || jc === "right" ? jc : "left",
  };
  const content: unknown[] = [];
  for (const r of Array.from(p.getElementsByTagNameNS(ns, "r"))) {
    const pr = child(r, "rPr");
    if (child(pr, "vanish")) continue;
    const marks: unknown[] = [];
    for (const [tag, type] of [
      ["b", "bold"],
      ["i", "italic"],
      ["u", "underline"],
      ["strike", "strike"],
    ] as const)
      if (child(pr, tag) && !["false", "0", "none", "off"].includes(value(pr, tag) ?? ""))
        marks.push({ type });
    const script = value(pr, "vertAlign");
    if (script === "superscript" || script === "subscript") marks.push({ type: script });
    if (value(pr, "highlight") === "yellow") marks.push({ type: "highlight" });
    const ink = value(pr, "color") ?? "";
    const color = /^[0-9a-f]{6}$/i.test(ink) ? "#" + ink : null;
    const fontFamily = fonts.find((f) => f === child(pr, "rFonts")?.getAttributeNS(ns, "ascii"));
    const fontSize = sizes.find((s) => parseInt(s) * 2 === Number(value(pr, "sz")));
    if (color || fontFamily || fontSize)
      marks.push({
        type: "textStyle",
        attrs: { color, fontFamily: fontFamily ?? null, fontSize: fontSize ?? null },
      });
    for (const t of Array.from(r.children)) {
      if (t.namespaceURI !== ns) continue;
      if (["br", "cr"].includes(t.localName)) content.push({ type: "hardBreak" });
      const text = t.localName === "t" ? t.textContent : t.localName === "tab" ? "\t" : "";
      if (text) content.push({ type: "text", text, ...(marks.length ? { marks } : {}) });
    }
  }
  return heading
    ? { type: "heading", attrs: { ...attrs, level: Number(heading[1]) }, content }
    : { type: "paragraph", attrs, content };
}
export function importWord(bytes: Uint8Array): { body: DraftBody; warnings: string[] } {
  const xml = stories(bytes);
  const root = xml.get("word/document.xml");
  const body = child(root, "body");
  if (!body || root?.localName !== "document") throw Error("Missing Word document");
  if (
    ["del", "ins", "moveFrom", "moveTo", "delText", "pPrChange", "rPrChange"].some(
      (t) => body.getElementsByTagNameNS(ns, t).length,
    )
  )
    throw Error("Resolve tracked changes in Word before importing.");
  if (
    ["altChunk", "txbxContent", "fldSimple", "fldChar", "instrText", "object"].some(
      (t) => body.getElementsByTagNameNS(ns, t).length,
    )
  )
    throw Error("Convert fields and embedded content to ordinary text in Word first.");
  const numbering = xml.get("word/numbering.xml");
  const definitions = new Map(
    children(numbering, "abstractNum").map((n) => [n.getAttributeNS(ns, "abstractNumId"), n]),
  );
  const lists = new Map(
    children(numbering, "num").map((n) => [
      n.getAttributeNS(ns, "numId"),
      definitions.get(value(n, "abstractNumId") ?? ""),
    ]),
  );
  const warnings = new Set<string>();
  const blocks: unknown[] = [];
  let last = "",
    items: unknown[] = [];
  for (const el of Array.from(body.children)) {
    if (el.localName === "sectPr") continue;
    if (el.localName === "tbl") {
      warnings.add("Tables converted to paragraphs in reading order.");
      for (const p of Array.from(el.getElementsByTagNameNS(ns, "p"))) blocks.push(paragraph(p));
      last = "";
      continue;
    }
    if (el.localName !== "p") throw Error("Unsupported Word layout. Save a simpler copy first.");
    const node = paragraph(el);
    const list = child(child(el, "pPr"), "numPr");
    const id = value(list, "numId");
    if (!id || id === "0") {
      blocks.push(node);
      last = "";
      continue;
    }
    const level = value(list, "ilvl") ?? "0";
    const def = children(lists.get(id), "lvl").find((n) => n.getAttributeNS(ns, "ilvl") === level);
    const bullet = value(def, "numFmt") === "bullet";
    warnings.add("Check list numbering and nesting against the original.");
    if (last !== id + "/" + level) {
      last = id + "/" + level;
      items = [];
      blocks.push({
        type: bullet ? "bulletList" : "orderedList",
        ...(bullet ? {} : { attrs: { start: Number(value(def, "start") ?? 1) } }),
        content: items,
      });
    }
    items.push({
      type: "listItem",
      content: [{ ...node, type: "paragraph", attrs: { textAlign: node.attrs.textAlign } }],
    });
  }
  if (!body.getElementsByTagNameNS(ns, "t").length) throw Error("No editable text found.");
  return { body: draftBody.parse({ type: "doc", content: blocks }), warnings: [...warnings] };
}
