import { draftBody } from "./drafts";
export function importText(bytes: Uint8Array) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (!text.trim() || text.includes("\0")) throw Error("No editable text");
  return {
    warnings: ["Plain text uses the default paragraph style."],
    body: draftBody.parse({
      type: "doc",
      content: text.split(/\r\n?|\n/).map((line) => ({
        type: "paragraph",
        ...(line ? { content: [{ type: "text", text: line }] } : {}),
      })),
    }),
  };
}
