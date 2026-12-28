import { cancelRequestBody, readJsonBody } from "./body.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("cancels an unread request body rejected from its headers", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("https://legalos.invalid/matter-index", {
    method: "POST",
    body,
  });
  await cancelRequestBody(request);
  assert(cancelled, "Rejected request stream should be cancelled");
});

Deno.test("cancels a request body when streamed bytes exceed the parsing limit", async () => {
  let cancelled = false;
  const request = new Request("https://legalos.invalid/matter-index", {
    method: "POST",
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"prompt":"too long"}'));
      },
      cancel() {
        cancelled = true;
      },
    }),
  });
  let rejected = false;
  try {
    await readJsonBody(request, 4);
  } catch {
    rejected = true;
  }
  assert(rejected, "Oversized streamed request should be rejected");
  assert(cancelled, "Oversized request stream should be cancelled");
});

Deno.test("accepts a bounded JSON request body unchanged", async () => {
  const request = new Request("https://legalos.invalid/matter-index", {
    method: "POST",
    body: JSON.stringify({ ticket: "synthetic" }),
  });
  const parsed = await readJsonBody(request, 128) as { ticket: string };
  assert(parsed.ticket === "synthetic", "Valid JSON payload should be preserved");
});
