import {
  AlignmentType,
  Bookmark,
  InternalHyperlink,
  FootnoteReferenceRun,
  EndnoteReferenceRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ImageRun,
  PageBreak,
  Header,
  Footer,
  PageNumber,
  Document,
  HeadingLevel,
  Paragraph,
  Packer,
  TextRun,
  LevelFormat,
} from "docx";
import type { JSONContent } from "@tiptap/core";
import { presets } from "./paper";
import { draftBody } from "./drafts";

export function wordFile(raw: JSONContent, title: string) {
  const body = draftBody.parse(raw);
  const targets: { node: JSONContent; anchor: string; label: string; level: number }[] = [];
  function scan(n: JSONContent) {
    if (n.type === "paragraph" && n.attrs?.["bookmark"]) {
      const { id, label } = n.attrs["bookmark"];
      targets.push({ node: n, anchor: "BM_" + id.replaceAll("-", ""), label, level: 0 });
    }
    if (n.type === "heading") {
      const id = n.attrs?.["anchor"];
      targets.push({
        node: n,
        anchor: id ? "LOS_" + id.replaceAll("-", "") : "Heading_" + targets.length,
        label:
          n.content
            ?.map((t) => t.text ?? "")
            .join("")
            .trim() || "Untitled heading",
        level: n.attrs?.["level"],
      });
    }
    n.content?.forEach(scan);
  }
  scan(body as JSONContent);
  const link = (h: (typeof targets)[number]) =>
    new InternalHyperlink({
      anchor: h.anchor,
      children: [new TextRun({ text: h.label, style: "Hyperlink" })],
    });
  const children: (Paragraph | Table)[] = [];
  const layout = body.attrs?.layout;
  const { w, h } = layout?.paper ?? presets.A4;
  const margin = (layout?.margin ?? 96) * 15;
  const config: {
    reference: string;
    levels: {
      level: number;
      format: (typeof LevelFormat)[keyof typeof LevelFormat];
      text: string;
      start: number;
    }[];
  }[] = [];
  function visit(
    node: JSONContent,
    depth = 0,
    numbering?: { reference: string; level: number },
    bullet = false,
    output: (Paragraph | Table)[] = children,
  ) {
    if (node.type === "contents") {
      output.push(
        new Paragraph({
          style: "LegalOSContents" + node.attrs?.["depth"],
          children: [new TextRun({ text: "Contents", bold: true })],
        }),
      );
      for (const h of targets.filter((h) => h.level > 0 && h.level <= node.attrs?.["depth"]))
        output.push(
          new Paragraph({
            style: "LegalOSEntry",
            indent: { left: (h.level - 1) * 240 },
            children: [link(h)],
          }),
        );
      return;
    }
    if (node.type === "pageBreak") {
      output.push(new Paragraph({ children: [new PageBreak()] }));
      return;
    }
    if (node.type === "image") {
      const a = node.attrs!;
      const data = Uint8Array.from(atob(a["src"].split(",")[1]), (c) => c.charCodeAt(0));
      output.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              data,
              type: "jpg",
              altText: { name: "Picture", title: "Picture", description: a["alt"] },
              transformation: { width: a["width"], height: a["height"] },
            }),
          ],
        }),
      );
      return;
    }
    if (node.type === "table") {
      output.push(
        new Table({
          width: { type: WidthType.PERCENTAGE, size: 100 },
          rows: node.content!.map(
            (row) =>
              new TableRow({
                children: row.content!.map((cell) => {
                  const inner: (Paragraph | Table)[] = [];
                  cell.content!.forEach((child) => visit(child, 0, undefined, false, inner));
                  return new TableCell({
                    children: inner,
                    ...(cell.type === "tableHeader" ? { shading: { fill: "EDF2F2" } } : {}),
                  });
                }),
                tableHeader: row.content!.every((cell) => cell.type === "tableHeader"),
                cantSplit: true,
              }),
          ),
        }),
      );
      return;
    }
    if (node.type === "orderedList" || node.type === "bulletList") {
      const reference = "list" + config.length;
      const ordered = node.type === "orderedList";
      if (ordered)
        config.push({
          reference,
          levels: [
            {
              level: depth,
              format:
                new Map([
                  ["a", LevelFormat.LOWER_LETTER],
                  ["A", LevelFormat.UPPER_LETTER],
                  ["i", LevelFormat.LOWER_ROMAN],
                  ["I", LevelFormat.UPPER_ROMAN],
                ]).get(node.attrs?.["type"]) ?? LevelFormat.DECIMAL,
              text: "%" + (depth + 1) + ".",
              start: node.attrs?.["start"] ?? 1,
            },
          ],
        });
      for (const item of node.content ?? [])
        item.content?.forEach((child, i) =>
          visit(
            child,
            depth + 1,
            ordered && !i ? { reference, level: depth } : undefined,
            !ordered && !i,
            output,
          ),
        );
      return;
    }
    const align = node.attrs?.["textAlign"];
    const heading = node.type === "heading" ? node.attrs?.["level"] : 0;
    const runs = node.content?.map((n) => {
      if (n.type === "endnote")
        return new EndnoteReferenceRun({ children: [new Paragraph(n.attrs?.["note"])] });
      if (n.type === "footnote")
        return new FootnoteReferenceRun({ children: [new Paragraph(n.attrs?.["note"])] });
      if (n.type === "crossReference") {
        const matches = targets.filter(
          (h) =>
            (h.node.attrs?.["anchor"] ?? h.node.attrs?.["bookmark"]?.id) === n.attrs?.["target"],
        );
        return matches.length === 1
          ? link(matches[0]!)
          : new TextRun("[Missing or ambiguous heading]");
      }
      if (n.type === "hardBreak") return new TextRun({ break: 1 });
      const mark = (name: string) => n.marks?.find((m) => m.type === name);
      const attrs = mark("textStyle")?.attrs;
      return new TextRun({
        text: n.text ?? "",
        characterSpacing: attrs?.["tracking"] ?? undefined,
        font: attrs?.["fontFamily"] ?? "Times New Roman",
        size: attrs?.["fontSize"]
          ? parseFloat(attrs["fontSize"]) * 2
          : heading === 1
            ? 36
            : heading
              ? 28
              : 24,
        bold: !!heading || !!mark("bold"),
        italics: !!mark("italic"),
        strike: !!mark("strike"),
        superScript: !!mark("superscript"),
        subScript: !!mark("subscript"),
        ...(mark("highlight") ? { highlight: "yellow" as const } : {}),
        ...(attrs?.["color"] ? { color: attrs["color"].slice(1) } : {}),
        ...(mark("underline") ? { underline: {} } : {}),
      });
    });
    output.push(
      new Paragraph({
        children:
          heading || node.attrs?.["bookmark"]
            ? [
                new Bookmark({
                  id: targets.find((h) => h.node === node)!.anchor,
                  children: runs ?? [],
                }),
              ]
            : (runs ?? []),
        alignment:
          align === "justify"
            ? AlignmentType.JUSTIFIED
            : align === "center"
              ? AlignmentType.CENTER
              : align === "right"
                ? AlignmentType.RIGHT
                : AlignmentType.LEFT,
        ...(heading
          ? {
              heading: [
                HeadingLevel.HEADING_1,
                HeadingLevel.HEADING_2,
                HeadingLevel.HEADING_3,
                HeadingLevel.HEADING_4,
                HeadingLevel.HEADING_5,
                HeadingLevel.HEADING_6,
              ][heading - 1],
            }
          : {}),
        ...(numbering ? { numbering } : bullet ? { bullet: { level: depth - 1 } } : {}),
        keepNext: node.attrs?.["keepNext"] ?? undefined,
        keepLines: node.attrs?.["keepLines"] ?? undefined,
        indent: {
          ...(node.attrs?.["inset"] ? { left: node.attrs["inset"] * 720 } : {}),
          ...(node.attrs?.["rightIndent"] ? { right: node.attrs["rightIndent"] * 20 } : {}),
          ...(node.attrs?.["firstLine"] > 0 ? { firstLine: node.attrs?.["firstLine"] * 20 } : {}),
          ...(node.attrs?.["firstLine"] < 0 ? { hanging: -node.attrs?.["firstLine"] * 20 } : {}),
        },
        spacing: {
          before: (node.attrs?.["before"] ?? 0) * 20,
          after: (node.attrs?.["after"] ?? 8) * 20,
          line: node.attrs?.["spacing"] ? Math.round(node.attrs["spacing"] * 240) : 320,
        },
      }),
    );
  }
  for (const block of body.content) visit(block as JSONContent);
  return new Document({
    creator: "LegalOS",
    title,
    numbering: { config },
    sections: [
      {
        ...(layout?.header
          ? { headers: { default: new Header({ children: [new Paragraph(layout.header)] }) } }
          : {}),
        ...(layout?.footer || layout?.numbers
          ? {
              footers: {
                default: new Footer({
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun(layout.footer),
                        ...(layout.numbers
                          ? [
                              new TextRun({
                                children: [
                                  "   ",
                                  PageNumber.CURRENT,
                                  " / ",
                                  PageNumber.TOTAL_PAGES,
                                ],
                              }),
                            ]
                          : []),
                      ],
                    }),
                  ],
                }),
              },
            }
          : {}),
        properties: {
          page: {
            size: {
              width: Math.min(w, h),
              height: Math.max(w, h),
              orientation: w > h ? "landscape" : "portrait",
            },
            margin: {
              top: margin,
              bottom: margin,
              left: margin,
              right: margin,
              header: Math.round(margin / 3),
              footer: Math.round(margin / 3),
            },
          },
        },
        children,
      },
    ],
  });
}
export async function exportWord(raw: JSONContent, title: string) {
  const blob = await Packer.toBlob(wordFile(raw, title));
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = (title.trim().replace(/[^\p{L}\p{N} ._-]/gu, "_") || "Draft") + ".docx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
