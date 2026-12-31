/** Read a remote runtime asset with an actual streamed byte ceiling. */
export async function readBoundedAsset(response: Response, maxBytes = 32 * 1024 * 1024) {
  if (!response.ok || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("OCR asset unavailable");
  }
  const declared = response.headers.get("content-length");
  let declaredBytes: number | null = null;
  if (declared !== null) {
    declaredBytes = Number(declared);
    if (!/^[0-9]+$/.test(declared) || !Number.isSafeInteger(declaredBytes) || declaredBytes > maxBytes) {
      // Release the response stream immediately when metadata already proves it is unusable.
      await response.body?.cancel().catch(() => undefined);
      throw new Error("OCR asset exceeds size limit");
    }
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("OCR asset body unavailable");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("OCR asset exceeds size limit");
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  // Fetch decodes compressed bodies, but Content-Length describes the wire bytes.
  const encoding = response.headers.get("content-encoding")?.toLowerCase();
  const decoded = encoding === "br" || encoding === "gzip" || encoding === "deflate";
  if (!decoded && declaredBytes !== null && size !== declaredBytes) {
    throw new Error("OCR asset length mismatch");
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}


/** Share one in-flight runtime-asset load per isolate; failed loads remain retryable. */
export function createCachedAssetLoader<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => {
    if (!cached) {
      const pending = Promise.resolve().then(load);
      cached = pending;
      void pending.catch(() => {
        if (cached === pending) cached = null;
      });
    }
    return cached;
  };
}
