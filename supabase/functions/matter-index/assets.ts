/** Read a remote runtime asset with an actual streamed byte ceiling. */
export async function readBoundedAsset(response: Response, maxBytes = 32 * 1024 * 1024) {
  if (!response.ok || !Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error("OCR asset unavailable");
  }
  const declared = response.headers.get("content-length");
  if (declared !== null) {
    if (!/^(0|[1-9][0-9]*)$/.test(declared) || Number(declared) > maxBytes) {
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
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
