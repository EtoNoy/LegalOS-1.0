import { Unzip, UnzipInflate } from "fflate";
import { SaxesParser } from "saxes";
import type { RetrievedMatterPassage } from "./contracts";

export const fileLimit = 1024 * 1024;
const decode = (bytes: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(bytes);

// Read only the main story. Never resolve relationships, external entities or macros.
function mainStory(bytes: Uint8Array) {
  let found = false,
    done = false,
    length = 0;
  const output = new Uint8Array(2 * fileLimit);
  const zip = new Unzip((file) => {
    if (file.name !== "word/document.xml") return;
    if (found) throw Error("Duplicate story");
    found = true;
    file.ondata = (error, chunk, final) => {
      if (error) throw error;
      output.set(chunk, length);
      length += chunk.length;
      done = final;
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 1024)
    zip.push(bytes.subarray(i, i + 1024), i + 1024 >= bytes.length);
  if (!done) throw Error("Incomplete story");
  const parser = new SaxesParser({ xmlns: true });
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const lines: string[] = [];
  let paragraph = "",
    reading = false,
    excluded = 0;
  const skip = ["del", "moveFrom", "txbxContent"];
  parser.on("doctype", () => {
    throw Error("DTD unsupported");
  });
  parser.on("opentag", (tag) => {
    if (tag.uri !== ns) return;
    if (skip.includes(tag.local)) excluded++;
    if (!excluded && tag.local === "t") reading = true;
    if (!excluded && ["br", "tab", "cr"].includes(tag.local)) paragraph += " ";
  });
  parser.on("text", (value) => {
    if (reading && !excluded) paragraph += value;
  });
  parser.on("closetag", (tag) => {
    if (tag.uri !== ns) return;
    if (tag.local === "t") reading = false;
    if (tag.local === "p" && !excluded) {
      lines.push(paragraph);
      paragraph = "";
    }
    if (skip.includes(tag.local)) excluded--;
  });
  parser.write(decode(output.subarray(0, length))).close();
  return lines;
}

export function extract(bytes: Uint8Array, filename: string) {
  if (!bytes.length || bytes.length > fileLimit) throw Error("Invalid size");
  if (/\.docx$/i.test(filename)) return mainStory(bytes);
  if (!/\.(txt|csv)$/i.test(filename) || bytes.includes(0)) throw Error("Unsupported file");
  return decode(bytes).split(/\r\n?|\n/);
}

const filler = new Set(
  "what when where who how why did does do is was are were have has had and or for from the this that with about can you tell me please in of on at to an it by".split(
    " ",
  ),
);
function tokens(text: string) {
  return (
    text
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((t) => !filler.has(t)) ?? []
  );
}
export type SourceFile = {
  firmId: string;
  matterId: string;
  documentId: string;
  versionId: string;
  name: string;
  filename: string;
  ocrPages?: number[];
};
type Files = { file: SourceFile; lines: string[] }[];
export function chunks(files: Files, query: string) {
  const terms = [...new Set(tokens(query))].slice(0, 32);
  const best: { score: number; passage: RetrievedMatterPassage }[] = [];
  for (const { file, lines } of files) {
    const { firmId, matterId, documentId, versionId, filename, name } = file;
    const pdf = /[.]pdf$/i.test(filename);
    const unit = pdf ? "Page" : /\.docx$/i.test(filename) ? "Paragraph" : "Line";
    for (let i = 0; i < lines.length;) {
      const start = i;
      let text = lines[i++]!;
      while (!pdf && i < lines.length && i - start < 12 && text.length + lines[i]!.length < 900)
        text += "\n" + lines[i++];
      for (let offset = 0; offset < text.length; offset += 800) {
        const content = text.slice(offset, offset + 900).trim();
        const words = new Set(tokens(content));
        const score = terms.filter((t) => words.has(t)).length;
        if (!content) continue;
        const heading =
          (file.ocrPages?.includes(start + 1) ? "OCR · " : "") +
          unit +
          " " +
          (start + 1) +
          (i > start + 1 ? "–" + i : "") +
          (offset ? " · offset " + offset : "");
        best.push({
          score,
          passage: {
            firmId,
            matterId,
            content,
            source: {
              sourceId: "",
              documentId,
              documentVersionId: versionId,
              chunkId: [versionId, start, offset].join("/"),
              documentName: name.slice(0, 500),
              pageStart: pdf ? start + 1 : null,
              pageEnd: pdf ? start + 1 : null,
              heading,
            },
          },
        });
      }
    }
  }
  return best;
}
export function rank(files: Files, query: string, limit = 8) {
  return select(chunks(files, query), limit);
}
export function select(items: ReturnType<typeof chunks>, limit = 8) {
  const best = items
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return best.map(({ passage }, i) => ({
    ...passage,
    source: { ...passage.source, sourceId: "S" + (i + 1) },
  }));
}
