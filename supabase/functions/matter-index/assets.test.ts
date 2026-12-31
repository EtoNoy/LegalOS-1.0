import { createCachedAssetLoader, readBoundedAsset } from "./assets.ts";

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

Deno.test("accepts valid leading-zero lengths and rejects oversized or malformed declarations", async () => {
  const leadingZero = await readBoundedAsset(
    new Response(new Uint8Array([1]), { headers: { "content-length": "01" } }),
    4,
  );
  assert(leadingZero.length === 1, "Valid decimal Content-Length should be accepted");

  for (const length of ["5", "invalid"]) {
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

Deno.test("cancels an OCR asset immediately when declared length is oversized", async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({
    cancel() {
      cancelled = true;
    },
  }), { headers: { "content-length": "5" } });
  let rejected = false;
  try {
    await readBoundedAsset(response, 4);
  } catch (error) {
    rejected = error instanceof Error && error.message.includes("size limit");
  }
  assert(rejected, "Oversized declared length must be rejected");
  assert(cancelled, "Response body must be cancelled before reading when metadata exceeds the limit");
});

Deno.test("cancels an OCR asset with malformed declared length", async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({
    cancel() {
      cancelled = true;
    },
  }), { headers: { "content-length": "not-a-number" } });
  try {
    await readBoundedAsset(response, 4);
  } catch {
    // Expected: malformed metadata is rejected before the body is read.
  }
  assert(cancelled, "Malformed response body must be cancelled");
});

Deno.test("rejects non-success OCR responses and releases their bodies", async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({
    cancel() {
      cancelled = true;
    },
  }), { status: 503 });
  try {
    await readBoundedAsset(response, 4);
  } catch {
    // Expected: unsuccessful responses are not OCR assets.
  }
  assert(cancelled, "Unsuccessful response body must be cancelled");
});


Deno.test("shares concurrent OCR runtime asset loads within an isolate", async () => {
  let calls = 0;
  const asset = new Uint8Array([1, 2, 3]);
  const load = createCachedAssetLoader(async () => {
    calls += 1;
    await Promise.resolve();
    return asset;
  });
  const [first, second] = await Promise.all([load(), load()]);
  assert(calls === 1, "Concurrent callers should share one underlying load");
  assert(first === asset && second === asset, "Callers should receive the cached asset value");
  assert(await load() === asset, "Later callers should reuse the successful result");
  assert(calls === 1, "A successful asset should only load once per isolate");
});

Deno.test("retries OCR runtime asset loading after a failed attempt", async () => {
  let calls = 0;
  const load = createCachedAssetLoader(async () => {
    calls += 1;
    if (calls === 1) throw new Error("synthetic CDN failure");
    return new Uint8Array([9]);
  });
  let rejected = false;
  try {
    await load();
  } catch (error) {
    rejected = error instanceof Error && error.message === "synthetic CDN failure";
  }
  assert(rejected, "The initial asset-loading failure should propagate");
  const recovered = await load();
  assert(recovered[0] === 9, "A later call should be able to recover");
  assert(calls === 2, "A failed promise must not poison the cache");
  await load();
  assert(calls === 2, "The recovered asset should then be cached");
});

Deno.test("compressed wire lengths allow decoded bytes only within the stream limit", async () => {
  for (const encoding of ["br", "gzip", "deflate"]) {
    const body = () => new Response(new Uint8Array(8), {
      headers: { "Content-Encoding": encoding, "Content-Length": "3" },
    });
    assert((await readBoundedAsset(body(), 8)).length === 8, "Lost decoded bytes");
    const failed = await readBoundedAsset(body(), 7).then(() => false, () => true);
    assert(failed, "Accepted oversized decoded body");
  }
});
