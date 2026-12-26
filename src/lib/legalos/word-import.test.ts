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
it("flattens tables with warning", () => {
  const out = importWord(zip("<w:tbl><w:tr><w:tc>" + para + "</w:tc></w:tr></w:tbl>"));
  expect(out.warnings[0]).toContain("Tables");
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
