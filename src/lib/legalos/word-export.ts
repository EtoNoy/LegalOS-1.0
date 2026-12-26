import {
  AlignmentType,
  Document,
  HeadingLevel,
  Paragraph,
  Packer,
  TextRun,
  LevelFormat,
} from "docx";
import type { JSONContent } from "@tiptap/core";
import { draftBody } from "./drafts";

export function wordFile(raw: JSONContent, title: string) {
  const body = draftBody.parse(raw);
  const children: Paragraph[] = [];
  const config: {
    reference: string;
    levels: { level: number; format: typeof LevelFormat.DECIMAL; text: string; start: number }[];
  }[] = [];
  function visit(
    node: JSONContent,
    depth = 0,
    numbering?: { reference: string; level: number },
    bullet = false,
  ) {
    if (node.type === "orderedList" || node.type === "bulletList") {
      const reference = "list" + config.length;
      const ordered = node.type === "orderedList";
      if (ordered)
        config.push({
          reference,
          levels: [
            {
              level: depth,
              format: LevelFormat.DECIMAL,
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
          ),
        );
      return;
    }
    const align = node.attrs?.["textAlign"];
    const heading = node.type === "heading" ? node.attrs?.["level"] : 0;
    const runs = node.content?.map((n) => {
      if (n.type === "hardBreak") return new TextRun({ break: 1 });
      const mark = (name: string) => n.marks?.find((m) => m.type === name);
      const attrs = mark("textStyle")?.attrs;
      return new TextRun({
        text: n.text ?? "",
        font: attrs?.["fontFamily"] ?? "Times New Roman",
        size: attrs?.["fontSize"]
          ? parseInt(attrs["fontSize"]) * 2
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
    children.push(
      new Paragraph({
        children: runs ?? [],
        alignment:
          align === "justify"
            ? AlignmentType.JUSTIFIED
            : align === "center"
              ? AlignmentType.CENTER
              : align === "right"
                ? AlignmentType.RIGHT
                : AlignmentType.LEFT,
        ...(heading
          ? { heading: heading === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2 }
          : {}),
        ...(numbering ? { numbering } : bullet ? { bullet: { level: depth - 1 } } : {}),
        ...(node.attrs?.["inset"] ? { indent: { left: node.attrs["inset"] * 720 } } : {}),
        spacing: {
          after: 160,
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
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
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
