import type { RetrievedMatterPassage } from "./contracts";
export { extract, fileLimit } from "../../../../supabase/functions/matter-index/extract";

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
              ocr: file.ocrPages?.includes(start + 1) ?? false,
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
  const sorted = items.filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  // Reserve the first pass for distinct documents so long files cannot crowd out contrary evidence.
  const seen = new Set<string>();
  const first: typeof sorted = [],
    extra: typeof sorted = [];
  for (const item of sorted) {
    const id = item.passage.source.documentId;
    (seen.has(id) ? extra : first).push(item);
    seen.add(id);
  }
  const best = first.concat(extra).slice(0, limit);
  return best.map(({ passage }, i) => ({
    ...passage,
    source: { ...passage.source, sourceId: "S" + (i + 1) },
  }));
}
