import { it, expect } from "vitest";
import { confirmFiling, fileQueueKey, queuePage, fileBatches } from "./filing-queue";
const files = Array.from(
  { length: 15000 },
  () => ({ name: "brief.pdf", size: 200, lastModified: 1 }) as File,
);
it("processes 15,000 same-metadata entries without dropping copies", async () => {
  expect(new Set(files.map(fileQueueKey)).size).toBe(15000);
  expect(queuePage(files, 999)).toMatchObject({ current: 599, pages: 600 });
  expect(queuePage(files, 0).files).toHaveLength(25);
  let active = 0,
    peak = 0;
  const result = await fileBatches(
    files,
    async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
    },
    () => false,
  );
  expect(peak).toBe(3);
  expect(result.completed.size).toBe(15000);
});
it("settles siblings, retains failed items and leaves remaining work untouched", async () => {
  const result = await fileBatches(
    files,
    async (f) => {
      if (f === files[1]) throw Error("offline");
    },
    () => false,
  );
  expect([...result.completed]).toEqual([files[0], files[2]]);
  expect(result.failures[0]?.file).toBe(files[1]);
  expect(result.completed.has(files[1]!)).toBe(false);
  let paused = false;
  const large = { size: 5e6 } as File;
  const stopped = await fileBatches(
    [large, ...files],
    async () => {
      paused = true;
    },
    () => paused,
  );
  expect([...stopped.completed]).toEqual([large]);
});
it("recovers lost confirmation only for the matching published digest", async () => {
  const commit = async () => {
    throw Error("connection lost");
  };
  await expect(
    confirmFiling("a", commit, async () => ({ status: "available", content_sha256: "a" })),
  ).resolves.toBeUndefined();
  for (const version of [
    null,
    { status: "failed", content_sha256: "a" },
    { status: "available", content_sha256: "b" },
  ]) {
    await expect(confirmFiling("a", commit, async () => version)).rejects.toThrow("access");
  }
  await expect(
    confirmFiling("a", commit, async () => ({ status: "uploading", content_sha256: null })),
  ).rejects.toThrow("connection lost");
  await expect(
    confirmFiling("a", commit, async () => {
      throw Error("sensitive database detail");
    }),
  ).rejects.toThrow("Could not confirm this version");
  await expect(
    confirmFiling("a", commit, async () => {
      throw Error("sensitive database detail");
    }),
  ).rejects.not.toThrow("sensitive database detail");
  await confirmFiling(
    "a",
    async () => {},
    async () => {
      throw Error("unexpected read");
    },
  );
});
