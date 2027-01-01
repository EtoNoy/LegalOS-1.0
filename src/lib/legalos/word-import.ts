import { Unzip, UnzipInflate } from "fflate";
import { paperSchema, draftBody, fonts, type DraftBody } from "./drafts";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const maxWordBytes = 12 * 1024 * 1024;
function stories(bytes: Uint8Array) {
  if (bytes.length > maxWordBytes || bytes[0] !== 80 || bytes[1] !== 75)
    throw Error("Invalid Word file");
  const xml = new Map<string, Element>();
  const media = new Map<string, string>();
  let count = 0,
    expanded = 0;
  const seen = new Set<string>();
  const zip = new Unzip((file) => {
    const name = file.name;
    if (++count > 2000 || seen.has(name) || /vbaProject|activeX|embeddings\//i.test(name))
      throw Error("Unsupported package");
    seen.add(name);
    const photo = /^word\/media\/[\w.-]+\.jpe?g$/i.test(name);
    const rels = name === "word/_rels/document.xml.rels";
    if (
      !photo &&
      !rels &&
      !/^word\/(document|numbering|header[0-9]+|footer[0-9]+|footnotes|endnotes)\.xml$/.test(name)
    )
      return;
    let text = "";
    const decoder = new TextDecoder("utf-8", { fatal: true });
    file.ondata = (err, data, final) => {
      if (err) throw err;
      expanded += data.length;
      if (expanded > 4000000) throw Error("Document too large");
      if (photo) {
        if (text.length <= 150000)
          for (let i = 0; i < data.length; i += 8192)
            text += String.fromCharCode(...data.subarray(i, i + 8192));
        if (final && text.length <= 149980 && text.startsWith("\xff\xd8\xff"))
          media.set(name, "data:image/jpeg;base64," + btoa(text));
        return;
      }
      text += decoder.decode(data, { stream: !final });
      if (!final) return;
      if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error("Unsafe XML");
      const doc = new DOMParser().parseFromString(text, "application/xml");
      if (
        doc.querySelector("parsererror") ||
        doc.documentElement.namespaceURI !==
          (rels ? "http://schemas.openxmlformats.org/package/2006/relationships" : ns)
      )
        throw Error("Invalid XML");
      xml.set(name, doc.documentElement);
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 1024)
    zip.push(bytes.subarray(i, i + 1024), i + 1024 >= bytes.length);
  return { xml, media };
}
function children(el: Element | undefined, tag: string) {
  return Array.from(el?.children ?? []).filter((n) => n.namespaceURI === ns && n.localName === tag);
}
const child = (el: Element | undefined, tag: string) => children(el, tag)[0];
const value = (el: Element | undefined, tag: string) => child(el, tag)?.getAttributeNS(ns, "val");
const enabled = (el: Element | undefined, tag: string) =>
  !!child(el, tag) && !["false", "0", "off", "none"].includes(value(el, tag) ?? "");
const contains = (el: Element | undefined, ...tags: string[]) =>
  tags.some((tag) => !!el?.getElementsByTagNameNS(ns, tag).length);
const tracked = [
  "del", "ins", "moveFrom", "moveTo", "delText", "pPrChange", "rPrChange",
  "sectPrChange", "tblPrChange", "trPrChange", "tcPrChange", "cellIns", "cellDel",
  "cellMerge", "moveFromRangeStart", "moveToRangeStart",
];
function anchorId(name: string | null | undefined) {
  const match =
    /^(?:LOS|BM)_([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/i.exec(
      name ?? "",
    );
  return match?.slice(1).join("-");
}
function readParagraph(p: Element, notes: Map<string, string>, warnings: Set<string>) {
  const props = child(p, "pPr");
  const heading = /^heading\s*([1-6])$/i.exec(value(props, "pStyle") ?? "");
  const jc = value(props, "jc");
  const spacing = Number(child(props, "spacing")?.getAttributeNS(ns, "line")) / 240;
  const inset = Number(child(props, "ind")?.getAttributeNS(ns, "left")) / 720;
  function points(tag: string, name: string, max: number) {
    const raw = child(props, tag)?.getAttributeNS(ns, name);
    if (raw == null) return null;
    const n = Math.round(Number(raw) / 20);
    return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
  }
  const hanging = points("ind", "hanging", 72);
  const flag = (key: string) =>
    child(props, key) ? !["0", "false", "off"].includes(value(props, key) ?? "") : null;
  const attrs = {
    before: points("spacing", "before", 120),
    after: points("spacing", "after", 120),
    rightIndent: points("ind", "right", 72),
    firstLine: hanging ? -hanging : points("ind", "firstLine", 72),
    keepNext: flag("keepNext"),
    keepLines: flag("keepLines"),
    spacing: [1, 1.15, 1.5, 2].includes(spacing) ? spacing : null,
    inset: [1, 2, 3].includes(inset) ? inset : null,
    textAlign: jc === "both" ? "justify" : jc === "center" || jc === "right" ? jc : "left",
  };
  const content: unknown[] = [];
  for (const r of Array.from(p.getElementsByTagNameNS(ns, "r"))) {
    const pr = child(r, "rPr");
    const parent = r.parentElement;
    const target =
      parent?.localName === "hyperlink" ? anchorId(parent.getAttributeNS(ns, "anchor")) : undefined;
    if (target) {
      if (children(parent ?? undefined, "r")[0] === r)
        content.push({ type: "crossReference", attrs: { target } });
      continue;
    }
    if (enabled(pr, "vanish")) {
      warnings.add("Hidden text was omitted. Check the original before relying on this draft.");
      continue;
    }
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
    const halfPoints = Number(value(pr, "sz"));
    const fontSize =
      Number.isInteger(halfPoints) && halfPoints >= 12 && halfPoints <= 288
        ? halfPoints / 2 + "pt"
        : null;
    const raw = Number(value(pr, "spacing"));
    const tracking = Number.isInteger(raw) && raw >= -20 && raw <= 200 ? raw : 0;
    if (color || fontFamily || fontSize || tracking)
      marks.push({
        type: "textStyle",
        attrs: {
          ...(tracking ? { tracking } : {}),
          color,
          fontFamily: fontFamily ?? null,
          fontSize: fontSize ?? null,
        },
      });
    for (const t of Array.from(r.children)) {
      if (t.namespaceURI !== ns) continue;
      if (t.localName === "footnoteReference" || t.localName === "endnoteReference") {
        const kind = t.localName === "endnoteReference" ? "endnote" : "footnote";
        const note = notes.get(kind + t.getAttributeNS(ns, "id"));
        if (!note) throw Error("Unsupported Word layout. Check footnotes.");
        content.push({ type: kind, attrs: { note } });
      }
      if (["br", "cr"].includes(t.localName)) content.push({ type: "hardBreak" });
      const text =
        t.localName === "t" ? t.textContent :
        t.localName === "tab" ? "\t" :
        t.localName === "noBreakHyphen" ? "\u2011" :
        t.localName === "softHyphen" ? "\u00ad" : "";
      if (text) content.push({ type: "text", text, ...(marks.length ? { marks } : {}) });
    }
  }
  const bookmark = child(p, "bookmarkStart")?.getAttributeNS(ns, "name");
  const id = anchorId(bookmark);
  if (!heading && id && bookmark?.startsWith("BM_"))
    Object.assign(attrs, {
      bookmark: { id, label: p.textContent?.trim().slice(0, 100) || "Bookmark" },
    });
  return heading
    ? {
        type: "heading",
        attrs: {
          ...attrs,
          level: Number(heading[1]),
          anchor: anchorId(child(p, "bookmarkStart")?.getAttributeNS(ns, "name")),
        },
        content,
      }
    : { type: "paragraph", attrs, content };
}
export function importWord(bytes: Uint8Array): { body: DraftBody; warnings: string[] } {
  const { xml, media } = stories(bytes);
  const relNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const targets = new Map(
    Array.from(xml.get("word/_rels/document.xml.rels")?.children ?? [])
      .filter((r) => !r.hasAttribute("TargetMode") || r.getAttribute("TargetMode") === "Internal")
      .map((r) => {
        const path = r.getAttribute("Target") ?? "";
        return [r.getAttribute("Id"), path.startsWith("/word/") ? path.slice(1) : "word/" + path];
      }),
  );
  const target = (el: Element | undefined, key = "id") =>
    targets.get(el?.getAttributeNS(relNs, key) ?? "") ?? "";
  const root = xml.get("word/document.xml");
  const body = child(root, "body");
  if (!body || root?.localName !== "document") throw Error("Missing Word document");
  if ([...xml.values()].some((part) => contains(part, ...tracked)))
    throw Error("Resolve tracked changes in Word before importing.");
  if (
    contains(body, "altChunk", "txbxContent", "fldSimple", "fldChar", "instrText", "object", "sdt")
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
  if (contains(body, "commentRangeStart", "commentRangeEnd", "commentReference"))
    warnings.add("Word comments were omitted. Review them in the original before sharing.");
  if (Array.from(body.getElementsByTagNameNS(ns, "hyperlink")).some(
    (link) => !anchorId(link.getAttributeNS(ns, "anchor")),
  ))
    warnings.add("Some hyperlinks were converted to text. Check links against the original.");
  if (contains(body, "sym", "pict"))
    warnings.add("Some symbols or drawings may be omitted. Compare the original.");
  if (Array.from(body.getElementsByTagNameNS(ns, "pStyle")).some(
    (style) => !/^(?:Normal|Heading\s*[1-6]|LegalOSContents[1-6]|LegalOSEntry)$/i.test(
      style.getAttributeNS(ns, "val") ?? "",
    ),
  ))
    warnings.add("Custom paragraph styles were converted to direct formatting. Check the original.");
  const notes = new Map<string, string>();
  for (const kind of ["footnote", "endnote"])
    for (const foot of children(xml.get("word/" + kind + "s.xml"), kind)) {
      if (contains(foot, "altChunk", "txbxContent", "fldSimple", "fldChar", "instrText", "object", "sdt"))
        throw Error("Convert fields and embedded content to ordinary text in Word first.");
      if (contains(foot, "tbl", "drawing", "pict"))
        warnings.add("Footnote or endnote tables and drawings may be omitted.");
      const text = children(foot, "p")
        .map((p) =>
          Array.from(p.getElementsByTagNameNS(ns, "r"))
            .map((r) => {
              if (enabled(child(r, "rPr"), "vanish")) {
                warnings.add("Hidden text was omitted. Check the original before relying on this draft.");
                return "";
              }
              return Array.from(r.children).map((t) => {
                if (t.namespaceURI !== ns) return "";
                if (t.localName === "t") return t.textContent;
                if (t.localName === "tab") return "\t";
                if (["br", "cr"].includes(t.localName)) return "\n";
                if (t.localName === "noBreakHyphen") return "\u2011";
                if (t.localName === "softHyphen") return "\u00ad";
                return "";
              }).join("");
            })
            .join(""),
        )
        .join("\n")
        .trim();
      if (text) notes.set(kind + foot.getAttributeNS(ns, "id"), text);
    }
  if (notes.size)
    warnings.add("Footnotes and endnotes imported as plain text. Check numbering and formatting.");
  if (
    Array.from(body.getElementsByTagNameNS(ns, "bookmarkStart")).some((el) =>
      el.getAttributeNS(ns, "name")?.startsWith("BM_"),
    )
  )
    warnings.add("Review imported bookmark labels. They use the target paragraph text.");
  const paragraph = (p: Element) => readParagraph(p, notes, warnings);
  const blocks: unknown[] = [];
  type Item = { type: "listItem"; content: unknown[] };
  const stack: { id: string; items: Item[] }[] = [];
  const numberTypes = new Map([
    ["lowerLetter", "a"],
    ["upperLetter", "A"],
    ["lowerRoman", "i"],
    ["upperRoman", "I"],
  ]);
  for (const el of Array.from(body.children)) {
    if (el.localName === "sectPr") continue;
    if (el.localName === "tbl") {
      const rows = children(el, "tr");
      if (contains(el, "drawing", "pict")) warnings.add("Pictures inside tables were omitted.");
      if (
        rows.length &&
        children(rows[0], "tc").length <= 32 &&
        rows.every(
          (r) =>
            children(r, "tc").length === children(rows[0], "tc").length &&
            children(r, "tc").every((c) => children(c, "p").length),
        ) &&
        !["gridSpan", "vMerge", "tbl"].some((t) => el.getElementsByTagNameNS(ns, t).length)
      ) {
        blocks.push({
          type: "table",
          content: rows.map((row) => ({
            type: "tableRow",
            content: children(row, "tc").map((cell) => ({
              type: child(child(row, "trPr"), "tblHeader") ? "tableHeader" : "tableCell",
              content: children(cell, "p").map(paragraph),
            })),
          })),
        });
        stack.length = 0;
        continue;
      }
      warnings.add("Tables converted to paragraphs in reading order.");
      for (const p of Array.from(el.getElementsByTagNameNS(ns, "p"))) blocks.push(paragraph(p));
      stack.length = 0;
      continue;
    }
    if (el.localName !== "p") throw Error("Unsupported Word layout. Save a simpler copy first.");
    const style = value(child(el, "pPr"), "pStyle") ?? "";
    if (/^LegalOSContents[1-6]$/.test(style) && el.textContent?.trim() === "Contents") {
      blocks.push({ type: "contents", attrs: { depth: Number(style.slice(-1)) } });
      stack.length = 0;
      continue;
    }
    if (
      style === "LegalOSEntry" &&
      child(el, "hyperlink") &&
      (blocks.at(-1) as { type?: string })?.type === "contents"
    ) {
      warnings.add("Generated contents entries refreshed from headings.");
      continue;
    }
    const standalone = !el.getElementsByTagNameNS(ns, "t").length;
    if (
      Array.from(el.getElementsByTagNameNS(ns, "br")).some(
        (b) => b.getAttributeNS(ns, "type") === "page",
      )
    ) {
      if (standalone) {
        blocks.push({ type: "pageBreak" });
        stack.length = 0;
        continue;
      }
      warnings.add("Check inline page breaks against the original.");
    }
    const pictures = el.getElementsByTagNameNS("*", "blip");
    if (pictures.length) {
      const src = media.get(target(pictures[0], "embed"));
      const size = el.getElementsByTagNameNS("*", "extent")[0];
      const w = Number(size?.getAttribute("cx")) / 9525,
        h = Number(size?.getAttribute("cy")) / 9525;
      if (standalone && pictures.length === 1 && src && w > 0 && h > 0) {
        const scale = Math.min(1, 480 / w, 560 / h);
        blocks.push({
          type: "image",
          attrs: {
            src,
            width: Math.max(1, Math.round(w * scale)),
            height: Math.max(1, Math.round(h * scale)),
            alt:
              el.getElementsByTagNameNS("*", "docPr")[0]?.getAttribute("descr")?.slice(0, 100) ??
              "Imported picture",
            title: null,
          },
        });
        stack.length = 0;
        continue;
      }
      warnings.add("Some pictures were omitted.");
    }
    const node = paragraph(el);
    const list = child(child(el, "pPr"), "numPr");
    const id = value(list, "numId");
    if (!id || id === "0") {
      blocks.push(node);
      stack.length = 0;
      continue;
    }
    const level = value(list, "ilvl") ?? "0";
    const def = children(lists.get(id), "lvl").find((n) => n.getAttributeNS(ns, "ilvl") === level);
    const bullet = value(def, "numFmt") === "bullet";
    warnings.add("Check list numbering and nesting against the original.");
    const requested = Number(level);
    const depth =
      Number.isInteger(requested) && requested >= 0 ? Math.min(stack.length, 8, requested) : 0;
    stack.length = Math.min(stack.length, depth + 1);
    if (stack[depth]?.id !== id) {
      const items: Item[] = [];
      const type = numberTypes.get(value(def, "numFmt") ?? "");
      const parent = stack[depth - 1]?.items.at(-1);
      (parent?.content ?? blocks).push({
        type: bullet ? "bulletList" : "orderedList",
        ...(bullet
          ? {}
          : { attrs: { start: Number(value(def, "start") ?? 1), ...(type ? { type } : {}) } }),
        content: items,
      });
      stack[depth] = { id, items };
    }
    stack[depth]!.items.push({
      type: "listItem",
      content: [
        {
          ...node,
          type: "paragraph",
          attrs: Object.fromEntries(Object.entries(node.attrs).filter(([key]) => key !== "level")),
        },
      ],
    });
  }
  if (!body.getElementsByTagNameNS(ns, "t").length) throw Error("No editable text found.");
  const section = child(body, "sectPr");
  const margin = Number(child(section, "pgMar")?.getAttributeNS(ns, "top")) / 15;
  function runningText(kind: "header" | "footer") {
    const references = children(section, kind + "Reference");
    if (references.length > 1 || references.some((ref) => !["default", null].includes(ref.getAttributeNS(ns, "type"))))
      warnings.add("First-page or alternate headers and footers use a single layout. Check the original.");
    const reference = references.find((ref) => ref.getAttributeNS(ns, "type") === "default") ?? references[0];
    const part = xml.get(target(reference));
    if (reference && !part) warnings.add("A referenced header or footer could not be imported.");
    return part;
  }
  const head = runningText("header");
  const foot = runningText("footer");
  const numbers = Array.from(foot?.getElementsByTagNameNS(ns, "instrText") ?? []).some(
    (t) => t.textContent?.trim() === "PAGE",
  );
  function label(part?: Element) {
    let text = "";
    for (const run of Array.from(part?.getElementsByTagNameNS(ns, "r") ?? [])) {
      if (child(run, "fldChar")) break;
      if (!enabled(child(run, "rPr"), "vanish")) text += child(run, "t")?.textContent ?? "";
      else warnings.add("Hidden text was omitted. Check the original before relying on this draft.");
    }
    if (text.trim().length > 60) warnings.add("Long header or footer text was shortened to 60 characters.");
    if (contains(part, "drawing", "pict", "tbl")) warnings.add("Header or footer drawings and tables may be omitted.");
    return text.trim().slice(0, 60);
  }
  const size = child(section, "pgSz");
  const page = paperSchema.safeParse({
    w: Number(size?.getAttributeNS(ns, "w")),
    h: Number(size?.getAttributeNS(ns, "h")),
  });
  if (size && !page.success)
    warnings.add("Unsupported paper size. Check the A4 layout before printing.");
  if (body.getElementsByTagNameNS(ns, "sectPr").length > 1)
    warnings.add("Multiple sections use the final section layout. Review page breaks and headers.");
  const margins = child(section, "pgMar");
  if (margins && (!([48, 72, 96].includes(margin)) || ["left", "right", "bottom"].some(
    (side) => margins.hasAttributeNS(ns, side) && Number(margins.getAttributeNS(ns, side)) / 15 !== margin,
  ))) warnings.add("Custom or asymmetric margins were converted to a supported uniform preset.");
  const layout = {
    ...(page.success && (page.data.w !== 11906 || page.data.h !== 16838)
      ? { paper: page.data }
      : {}),
    header: label(head),
    footer: label(foot),
    numbers,
    margin: [48, 72, 96].includes(margin) ? margin : 96,
  };
  return {
    body: draftBody.parse({ type: "doc", attrs: { layout }, content: blocks }),
    warnings: [...warnings],
  };
}
