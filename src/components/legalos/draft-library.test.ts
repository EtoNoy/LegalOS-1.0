import { it, expect } from "vitest";
import { draftBody } from "@/lib/legalos/drafts";
import { starters, startDocument } from "@/lib/legalos/draft-templates";
import { importText } from "@/lib/legalos/text-import";
it.each(starters.map(([name], i) => [name, i] as const))("validates template %s", (_, i) => {
  expect(draftBody.safeParse(startDocument(i).body).success).toBe(true);
});
it("preserves empty lines and literal text without rendering markup", () => {
  const { body } = importText(new TextEncoder().encode("One\r\n\r\n<em>Three</em>"));
  expect(body.content).toHaveLength(3);
  expect(body.content[2]).toMatchObject({ content: [{ text: "<em>Three</em>" }] });
  expect(() => importText(new Uint8Array([0, 1, 2]))).toThrow();
});
