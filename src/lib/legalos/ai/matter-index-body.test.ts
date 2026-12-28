import { expect, it } from "vitest";
import { readJsonBody } from "../../../../supabase/functions/matter-index/body.ts";

it("reads valid JSON when Content-Length is not supplied", async () => {
  const request = new Request("https://legalos.test/index", {
    method: "POST",
    body: JSON.stringify({ ticket: "synthetic" }),
  });
  expect(await readJsonBody(request)).toEqual({ ticket: "synthetic" });
});

it("rejects a streamed body that exceeds the byte limit", async () => {
  const request = new Request("https://legalos.test/index", {
    method: "POST",
    body: JSON.stringify({ prompt: "x".repeat(100) }),
  });
  await expect(readJsonBody(request, 32)).rejects.toThrow("too large");
});

it("rejects malformed JSON and missing bodies", async () => {
  const malformed = new Request("https://legalos.test/index", { method: "POST", body: "{" });
  await expect(readJsonBody(malformed)).rejects.toThrow();
  const empty = new Request("https://legalos.test/index", { method: "POST" });
  await expect(readJsonBody(empty)).rejects.toThrow("Missing request body");
});
