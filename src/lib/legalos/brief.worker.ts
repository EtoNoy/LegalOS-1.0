import { buildBrief } from "./brief-pdf";
import type { Entry } from "./brief";

type Job = { title: string; instructions: string; entries: Entry[] };
self.onmessage = async ({ data: { title, instructions, entries } }: MessageEvent<Job>) => {
  let index = 0;
  try {
    const bytes = await buildBrief(
      title,
      instructions,
      entries,
      () =>
        new Promise<ArrayBuffer>((resolve, reject) => {
          self.onmessage = ({ data }) => {
            self.onmessage = null;
            if (data instanceof ArrayBuffer) resolve(data);
            else reject(Error("Invalid input"));
          };
          self.postMessage({ type: "read", index: index++ });
        }),
      new AbortController().signal,
    );
    self.postMessage({ type: "done", bytes }, { transfer: [bytes.buffer] });
  } catch {
    self.postMessage({ type: "invalid" });
  }
};
