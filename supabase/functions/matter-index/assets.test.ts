import { readBoundedAsset } from "./assets.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("reads chunked OCR assets without requiring Content-Length", async () => {
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2]));
      controller.enqueue(new Uint8Array([3, 4]));
      controller.close();
    },
  }));
  const bytes = await readBoundedAsset(response, 4);
  assert(bytes.length === 4, "Expected all streamed bytes");
  assert(bytes[0] === 1 && bytes[3] === 4, "Streamed bytes changed");
});

Deno.test("rejects an oversized streamed OCR asset and cancels its body", async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array([1, 2]));
      controller.enqueue(new Uint8Array([3, 4]));
    },
    cancel() {
      cancelled = true;
    },
  }));
  let rejected = false;
  try {
    await readBoundedAsset(response, 3);
  } catch (error) {
    rejected = error instanceof Error && error.message.includes("size limit");
  }
  assert(rejected, "Stream exceeding the byte ceiling must be rejected");
  assert(cancelled, "Oversized response body must be cancelled");
});

Deno.test("rejects oversized or malformed declared lengths before reading", async () => {
  for (const length of ["5", "01", "invalid"]) {
    const response = new Response(new Uint8Array([1]), {
      headers: { "content-length": length },
    });
    let rejected = false;
    try {
      await readBoundedAsset(response, 4);
    } catch {
      rejected = true;
    }
    assert(rejected, `Invalid declared length should be rejected: ${length}`);
  }
});
