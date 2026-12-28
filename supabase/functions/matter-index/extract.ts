import { Unzip, UnzipInflate } from "fflate";
import { SaxesParser } from "saxes";

export const fileLimit = 1024 * 1024;
const decode = (bytes: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(bytes);

// Read only the main story. Never resolve relationships, external entities or macros.
function mainStory(bytes: Uint8Array) {
  let found = false,
    done = false,
    tooLarge = false,
    tooManyEntries = false,
    entryCount = 0,
    length = 0;
  // Bound decompressed DOCX story data independently of the compressed upload
  // size. A small ZIP can expand far beyond the original 1 MiB input limit.
  const maxStoryBytes = 2 * fileLimit;
  const output = new Uint8Array(maxStoryBytes);
  const zip = new Unzip((file) => {
    entryCount++;
    if (entryCount > 4096) {
      tooManyEntries = true;
      return;
    }
    if (file.name !== "word/document.xml") return;
    if (found) throw Error("Duplicate story");
    found = true;
    file.ondata = (error, chunk, final) => {
      if (error) {
        tooLarge = true;
        return;
      }
      if (chunk.length > maxStoryBytes - length) {
        tooLarge = true;
        return;
      }
      output.set(chunk, length);
      length += chunk.length;
      done = final;
    };
    file.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 1024)
    zip.push(bytes.subarray(i, i + 1024), i + 1024 >= bytes.length);
  if (tooManyEntries) throw Error("DOCX archive contains too many entries");
  if (tooLarge) throw Error("Expanded DOCX story exceeds the extraction limit");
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
