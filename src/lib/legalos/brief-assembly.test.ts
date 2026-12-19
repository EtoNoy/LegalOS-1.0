import { it, expect, vi, afterEach } from "vitest";
import { assembleBrief } from "./brief-assembly";
const entry = {
  id: "a",
  name: "A",
  version: 1,
  versionId: "v",
  size: 3,
  hash: "fingerprint",
  label: "A",
  pages: "",
};
function fixture() {
  const post = vi.fn(),
    terminate = vi.fn();
  let worker: Worker;
  vi.stubGlobal(
    "Worker",
    class {
      constructor() {
        worker = this as unknown as Worker;
      }
      postMessage = post;
      terminate = terminate;
    },
  );
  const control = new AbortController();
  const read = vi.fn(async () => new ArrayBuffer(3));
  const promise = assembleBrief("Test", "", [entry], read, control.signal);
  const send = (data: unknown) => worker.onmessage!(new MessageEvent("message", { data }));
  return { control, post, terminate, read, promise, send };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("transfers verified bytes only on ordered request and disposes the worker", async () => {
  const f = fixture();
  expect(f.read).not.toHaveBeenCalled();
  await f.send({ type: "read", index: 0 });
  expect(f.read).toHaveBeenCalledWith(entry);
  const bytes = f.post.mock.calls[1]![0];
  expect(f.post.mock.calls[1]![1]).toEqual([bytes]);
  const output = new Uint8Array([1, 2]);
  f.send({ type: "done", bytes: output });
  expect(await f.promise).toEqual(output);
  expect(f.terminate).toHaveBeenCalledOnce();
});
it("terminates synchronous assembly on cancellation", async () => {
  const f = fixture();
  await f.send({ type: "read", index: 0 });
  f.control.abort();
  await expect(f.promise).rejects.toMatchObject({ name: "AbortError" });
  expect(f.terminate).toHaveBeenCalledOnce();
});
it("times out unresponsive assembly", async () => {
  vi.useFakeTimers();
  const f = fixture();
  vi.advanceTimersByTime(60000);
  await expect(f.promise).rejects.toThrow("timed out");
  expect(f.terminate).toHaveBeenCalledOnce();
});
it.each([
  { type: "read", index: 1 },
  { type: "done", bytes: new Uint8Array([1]) },
  { type: "invalid" },
])("rejects unexpected replies %o", async (data) => {
  const f = fixture();
  f.send(data);
  await expect(f.promise).rejects.toThrow();
  expect(f.read).not.toHaveBeenCalled();
  expect(f.terminate).toHaveBeenCalledOnce();
});
