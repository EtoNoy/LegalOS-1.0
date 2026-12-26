import { expect, it } from "vitest";
import { Packer } from "docx";
import { unzipSync, strFromU8 } from "fflate";
import { wordFile } from "./word-export";
import { draftBody } from "./drafts";

it("writes A4 Word XML with inline formatting, lists and escaped client text", async () => {
  const text = {
    type: "text",
    text: "Lee & <Jones>",
    marks: [
      { type: "bold" },
      { type: "textStyle", attrs: { fontSize: "14pt", fontFamily: "Arial" } },
    ],
  };
  const paragraph = { type: "paragraph", content: [text] };
  const doc = wordFile(
    {
      type: "doc",
      content: [
        { ...paragraph, type: "heading", attrs: { level: 1, textAlign: "center" } },
        {
          type: "orderedList",
          attrs: { start: 2 },
          content: [{ type: "listItem", content: [paragraph] }],
        },
      ],
    },
    "Advice",
  );
  const files = unzipSync(await Packer.toBuffer(doc));
  const xml = strFromU8(files["word/document.xml"]!);
  for (const s of [
    "w:pgSz",
    "11906",
    "16838",
    "Heading1",
    "center",
    "w:numPr",
    "Lee &amp; &lt;Jones&gt;",
    "Arial",
    "28",
    "<w:b",
  ])
    expect(xml).toContain(s);
  expect(xml).not.toContain("<Jones>");
});
it("rejects unsafe styles and invalid list structure", () => {
  const parse = (node: unknown) => draftBody.safeParse({ type: "doc", content: [node] }).success;
  expect(parse({ type: "paragraph", attrs: { textAlign: "left;color:red" } })).toBe(false);
  expect(parse({ type: "bulletList", content: [{ type: "text", text: "x" }] })).toBe(false);
});

it("exports every starter and legacy unstyled paragraphs", async () => {
  const { starters, startDocument } = await import("./draft-templates");
  for (const index of starters.keys()) {
    const draft = startDocument(index);
    expect(draftBody.safeParse(draft.body).success).toBe(true);
    expect(
      (
        await Packer.toBuffer(
          wordFile(draft.body as import("@tiptap/core").JSONContent, draft.title),
        )
      ).length,
    ).toBeGreaterThan(1000);
  }
});
