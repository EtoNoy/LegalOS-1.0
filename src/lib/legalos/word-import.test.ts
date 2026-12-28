import { it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { Packer } from "docx";
import { wordFile } from "./word-export";
import { importWord } from "./word-import";
const zip = (s: string, extra: Record<string, Uint8Array> = {}) =>
  zipSync({
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        s +
        "</w:body></w:document>",
    ),
    ...extra,
  });
const para = "<w:p><w:r><w:t>A &amp; B</w:t></w:r></w:p>";
it("round trips Word headings, colours, lists and direct formatting", async () => {
  const text = {
    type: "text",
    text: "Legal & Co",
    marks: [
      { type: "textStyle", attrs: { fontFamily: "Georgia", fontSize: "14pt", color: "#123456" } },
      { type: "highlight" },
      { type: "bold" },
    ],
  };
  const paragraph = { type: "paragraph", content: [text] };
  const doc = wordFile(
    {
      type: "doc",
      content: [
        {
          ...paragraph,
          type: "heading",
          attrs: { level: 2, textAlign: "right", spacing: 1.5, inset: 1 },
        },
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [{ type: "listItem", content: [paragraph] }],
        },
      ],
    },
    "Test",
  );
  const result = importWord(new Uint8Array(await Packer.toBuffer(doc)));
  expect(result.body.content[0]).toMatchObject({
    type: "heading",
    attrs: { level: 2, textAlign: "right", spacing: 1.5, inset: 1 },
  });
  expect(result.body.content[1]).toMatchObject({ type: "orderedList", attrs: { start: 3 } });
  for (const v of ["Georgia", "14pt", "#123456", "highlight", "bold", "Legal & Co"])
    expect(JSON.stringify(result.body)).toContain(v);
});
it("preserves editable table cells", () => {
  const out = importWord(zip("<w:tbl><w:tr><w:tc>" + para + "</w:tc></w:tr></w:tbl>"));
  expect(out.body.content[0]?.type).toBe("table");
  expect(JSON.stringify(out.body)).toContain("A & B");
});
it.each(["del", "ins", "instrText", "txbxContent", "altChunk"])("rejects unsupported %s", (tag) =>
  expect(() => importWord(zip(para + "<w:" + tag + "/>"))).toThrow(),
);
it("rejects malformed archives, oversized expanded stories and macros", () => {
  for (const data of [
    new Uint8Array([1, 2]),
    zip("bad"),
    zip(para, { "word/vbaProject.bin": new Uint8Array([1]) }),
    zip(para + " ".repeat(4000000)),
  ])
    expect(() => importWord(data)).toThrow();
});
it("round trips page settings, a manual break and embedded JPEG without external requests", async () => {
  const layout = { header: "Private", footer: "Firm", numbers: true, margin: 72 };
  const attrs = {
    src: "data:image/jpeg;base64,/9j/2Q==",
    width: 24,
    height: 16,
    title: null,
    alt: "Example",
  };
  const file = wordFile(
    {
      type: "doc",
      attrs: { layout },
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Test" }] },
        { type: "pageBreak" },
        { type: "image", attrs },
      ],
    },
    "Example",
  );
  const result = importWord(new Uint8Array(await Packer.toBuffer(file)));
  expect(result.body.attrs?.layout).toEqual(layout);
  expect(result.body.content[1]?.type).toBe("pageBreak");
  expect(result.body.content[2]).toMatchObject({
    type: "image",
    attrs: { src: attrs.src, width: 24, height: 16 },
  });
});
