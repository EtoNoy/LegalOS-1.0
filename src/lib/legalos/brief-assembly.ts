import { checkSelection, type Entry } from "./brief";

export class AssemblyFailure extends Error {}
export async function assembleBrief(
  title: string,
  instructions: string,
  entries: Entry[],
  read: (entry: Entry) => Promise<ArrayBuffer>,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  checkSelection(entries, entries);
  let worker: Worker;
  try {
    worker = new Worker(new URL("./brief.worker.ts", import.meta.url), { type: "module" });
  } catch {
    throw new AssemblyFailure("Brief assembly requires browser worker support.");
  }
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: () => void = () => {};
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      let index = 0,
        reading = false;
      const failed = () =>
        reject(
          new AssemblyFailure(
            "Brief assembly stopped. Check browser worker support and PDF compatibility.",
          ),
        );
      const watch = () => {
        clearTimeout(timer);
        timer = setTimeout(
          () =>
            reject(
              new AssemblyFailure(
                "PDF processing timed out. Try fewer pages or a smaller flattened file.",
              ),
            ),
          60000,
        );
      };
      stop = () => reject(signal.reason);
      signal.addEventListener("abort", stop, { once: true });
      worker.onerror = failed;
      worker.onmessageerror = failed;
      worker.onmessage = async ({ data }) => {
        if (signal.aborted || reading) return failed();
        if (data?.type === "invalid") return reject(new Error("Unsupported brief content"));
        if (
          data?.type === "done" &&
          index === entries.length &&
          data.bytes instanceof Uint8Array &&
          data.bytes.length
        )
          return resolve(data.bytes);
        const entry = entries[index];
        if (!entry || data?.type !== "read" || data.index !== index) return failed();
        reading = true;
        clearTimeout(timer);
        try {
          const bytes = await read(entry);
          if (closed) return;
          signal.throwIfAborted();
          if (bytes.byteLength !== entry.size) throw Error("Size mismatch");
          reading = false;
          index++;
          watch();
          worker.postMessage(bytes, [bytes]);
        } catch (error) {
          reject(error);
        }
      };
      watch();
      worker.postMessage({ title, instructions, entries });
    });
  } finally {
    closed = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    worker.terminate();
  }
}
