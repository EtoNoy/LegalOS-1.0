// Metadata equality does not establish content equality.
const keys = new WeakMap<File, string>();
let next = 0;
export function fileQueueKey(file: File) {
  let key = keys.get(file);
  if (!key) {
    key = "entry-" + ++next;
    keys.set(file, key);
  }
  return key;
}

export function queuePage(files: File[], page: number) {
  const pages = Math.max(1, Math.ceil(files.length / 25));
  const current = Math.min(Math.max(0, page), pages - 1);
  return { current, pages, files: files.slice(current * 25, current * 25 + 25) };
}

// Wait for all in-flight finalisations before exposing a retry. Keep large files serial.
export async function fileBatches(
  files: File[],
  send: (file: File) => Promise<void>,
  pause: () => boolean,
) {
  const completed = new Set<File>();
  const failures: { file: File; error: unknown }[] = [];
  let i = 0;
  while (i < files.length && !pause()) {
    const batch = [files[i++]!];
    while (
      batch.length < 3 &&
      i < files.length &&
      batch[0]!.size <= 2 ** 20 &&
      files[i]!.size <= 2 ** 20
    )
      batch.push(files[i++]!);
    await Promise.all(
      batch.map(async (file) => {
        try {
          await send(file);
          completed.add(file);
        } catch (error) {
          failures.push({ file, error });
        }
      }),
    );
    if (failures.length) break;
  }
  return { completed, failures };
}

// A lost response can mean that the transaction committed. Never abandon the
// uploaded version or send its bytes again while resolving that uncertainty.
export async function confirmFiling(
  digest: string,
  commit: () => Promise<void>,
  read: () => Promise<{ status: string; content_sha256: string | null } | null>,
) {
  try {
    await commit();
  } catch (error) {
    let version: { status: string; content_sha256: string | null } | null;
    try {
      version = await read();
    } catch {
      // Do not leak database/provider details when the confirmation read also fails.
      throw Error(
        "Could not confirm this version. Check the document and your access before trying again.",
      );
    }
    if (version?.status === "available" && version.content_sha256 === digest) return;
    if (version?.status === "uploading") throw error;
    throw Error(
      "Could not confirm this version. Check the document and your access before trying again.",
    );
  }
}
