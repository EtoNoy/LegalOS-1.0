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

it.each([
  { w: 20160, h: 12240 },
  { w: 12240, h: 15840 },
  { w: 12222, h: 13666 },
])("round trips sized paper, advanced paragraph and character settings %o", async (paper) => {
  const attrs = {
    level: 5,
    firstLine: -18,
    rightIndent: 36,
    keepNext: true,
    keepLines: true,
    before: 6,
    after: 12,
  };
  const style = { fontFamily: "Aptos", fontSize: "13.5pt", tracking: -10 };
  const doc = wordFile(
    {
      type: "doc",
      attrs: { layout: { header: "File", footer: "Private", numbers: true, margin: 72, paper } },
      content: [
        {
          type: "heading",
          attrs,
          content: [{ type: "text", text: "Brief", marks: [{ type: "textStyle", attrs: style }] }],
        },
      ],
    },
    "Brief",
  );
  const { body } = importWord(new Uint8Array(await Packer.toBuffer(doc)));
  expect(body.attrs?.layout?.paper).toEqual(paper);
  expect(body.content[0]).toMatchObject({
    type: "heading",
    attrs,
    content: [
      {
        text: "Brief",
        marks: expect.arrayContaining([
          expect.objectContaining({ type: "textStyle", attrs: expect.objectContaining(style) }),
        ]),
      },
    ],
  });
});
it("warns when paper exceeds supported bounds", () => {
  const result = importWord(zip(para + '<w:sectPr><w:pgSz w:w="10" w:h="200000"/></w:sectPr>'));
  expect(result.warnings.join(" ")).toContain("Unsupported paper size");
});

it("keeps lettered clauses, nested Roman subparagraphs and returning parent levels", async () => {
  const item = (text: string) => ({
    type: "listItem",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  const sub = {
    type: "orderedList",
    attrs: { start: 2, type: "i" },
    content: [item("Particulars")],
  };
  const parent = {
    type: "orderedList",
    attrs: { start: 3, type: "A" },
    content: [{ type: "listItem", content: [...item("Conditions").content, sub] }, item("Term")],
  };
  const file = wordFile({ type: "doc", content: [parent] }, "Terms");
  const { body } = importWord(new Uint8Array(await Packer.toBuffer(file)));
  expect(body.content).toMatchObject([parent]);
});

it("exports native notes and linked headings without private review data, then imports them", async () => {
  const anchor = crypto.randomUUID();
  const attrs = {
    review: {
      tracking: true,
      changes: [
        {
          by: "Author",
          at: new Date().toISOString(),
          index: 2,
          count: 1,
          before: [
            { type: "paragraph", content: [{ type: "text", text: "Hidden earlier draft" }] },
          ],
        },
      ],
      threads: [
        {
          from: 1,
          to: 1,
          resolved: false,
          quote: "",
          messages: [{ by: "Author", at: new Date().toISOString(), text: "Internal review only" }],
        },
      ],
    },
  };
  const content = [
    { type: "contents", attrs: { depth: 4 } },
    {
      type: "heading",
      attrs: { level: 1, anchor },
      content: [{ type: "text", text: "Jurisdiction" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "See " },
        { type: "crossReference", attrs: { target: anchor } },
        { type: "footnote", attrs: { note: "Evidence Act 1995, s 55." } },
      ],
    },
  ];
  const file = wordFile({ type: "doc", attrs, content }, "Test");
  const bytes = new Uint8Array(await Packer.toBuffer(file));
  const { unzipSync, strFromU8 } = await import("fflate");
  const parts = unzipSync(bytes);
  const xml = strFromU8(parts["word/document.xml"]!);
  expect(xml).toContain("footnoteReference");
  expect(xml).toContain("w:hyperlink");
  expect(strFromU8(parts["word/footnotes.xml"]!)).toContain("Evidence Act 1995");
  expect(xml).not.toMatch(/Hidden earlier draft|Internal review only/);
  expect(importWord(bytes).body.content).toMatchObject(content);
});

it("distinguishes footnotes and endnotes with the same numeric ID and keeps bookmark links", async () => {
  const id = crypto.randomUUID();
  const content = [
    {
      type: "paragraph",
      attrs: { bookmark: { id, label: "Clause A" } },
      content: [{ type: "text", text: "Clause A" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Clause reference " },
        { type: "crossReference", attrs: { target: id } },
        { type: "endnote", attrs: { note: "End authority" } },
        { type: "footnote", attrs: { note: "Page authority" } },
      ],
    },
  ];
  const file = wordFile({ type: "doc", content }, "Terms");
  const { body } = importWord(new Uint8Array(await Packer.toBuffer(file)));
  expect(body.content).toMatchObject(content);
});

it("reports omitted comments, true hidden text, custom styles and external link targets", () => {
  const result = importWord(zip(
    '<w:p><w:pPr><w:pStyle w:val="CustomLegal"/></w:pPr>' +
      '<w:commentRangeStart w:id="1"/><w:r><w:t>Visible</w:t></w:r>' +
      '<w:r><w:rPr><w:vanish w:val="0"/></w:rPr><w:t> Not hidden</w:t></w:r>' +
      '<w:r><w:rPr><w:vanish/></w:rPr><w:t>SECRET</w:t></w:r>' +
      '<w:hyperlink><w:r><w:t> Display text</w:t></w:r></w:hyperlink>' +
      '<w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r></w:p>' +
      '<w:sectPr><w:pgMar w:top="1440" w:left="720"/></w:sectPr>',
  ));
  const out = JSON.stringify(result.body);
  expect(out).toContain("Not hidden");
  expect(out).toContain("Display text");
  expect(out).not.toContain("SECRET");
  for (const warning of ["Word comments", "Hidden text", "Custom paragraph styles", "hyperlinks", "asymmetric margins"])
    expect(result.warnings.join(" ")).toContain(warning);
});

it.each(["sectPrChange", "tblPrChange", "cellDel", "moveFromRangeStart"])(
  "rejects unsupported tracked structural changes: %s",
  (tag) => expect(() => importWord(zip(para + "<w:" + tag + "/>"))).toThrow("Resolve tracked changes"),
);

it("rejects tracked changes in native footnotes rather than silently flattening them", () => {
  const footnotes = '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:footnote w:id="1"><w:p><w:r><w:rPr><w:rPrChange/></w:rPr><w:t>Note</w:t></w:r></w:p></w:footnote></w:footnotes>';
  expect(() => importWord(zip(para, { "word/footnotes.xml": strToU8(footnotes) }))).toThrow("Resolve tracked changes");
});

it("preserves non-breaking and soft hyphens in legal text", () => {
  const result = importWord(zip('<w:p><w:r><w:t>File</w:t><w:noBreakHyphen/><w:t>123</w:t><w:softHyphen/></w:r></w:p>'));
  const block = result.body.content[0];
  expect(block?.type).toBe("paragraph");
  if (block?.type === "paragraph")
    expect(block.content?.map((node) => node.type === "text" ? node.text : "").join("")).toBe("File\u2011123\u00ad");
});

it("imports a non-first default header and flags alternate layouts", () => {
  const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="h2" Target="/word/header2.xml"/><Relationship Id="h1" Target="header1.xml"/></Relationships>';
  const header = (text: string) => '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p></w:hdr>';
  const result = importWord(zip(para + '<w:sectPr xmlns:r="' + r +
    '"><w:headerReference w:type="first" r:id="h1"/><w:headerReference w:type="default" r:id="h2"/></w:sectPr>', {
      "word/_rels/document.xml.rels": strToU8(rels),
      "word/header1.xml": strToU8(header("First page")),
      "word/header2.xml": strToU8(header("Default header")),
    }));
  expect(result.body.attrs?.layout?.header).toBe("Default header");
  expect(result.warnings.join(" ")).toContain("alternate headers");
});
