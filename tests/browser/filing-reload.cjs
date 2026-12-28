// Run with playwright-core on NODE_PATH and a locally installed Chromium.
const { chromium } = require("playwright-core");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
(async () => {
  const source = execFileSync(
    "bun",
    ["build", "src/lib/legalos/filing-recovery.ts", "--target=browser"],
    { encoding: "utf8" },
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  });
  try {
    const page = await browser.newPage();
    await page.route("**/*", (r) =>
      r.fulfill(
        r.request().url().endsWith("/module.js")
          ? { contentType: "application/javascript", body: source }
          : { contentType: "text/html", body: "<title>Local synthetic fixture</title>" },
      ),
    );
    await page.goto("https://filing.invalid/");
    await page.evaluate(async () => {
      const lib = await import("/module.js");
      const q = await lib.recovery("user:firm", true);
      const files = ["one", "two", "three", "four"].map(
        (text) => new File([text], "private.pdf", { lastModified: 42 }),
      );
      await q.save(
        files,
        { scope: "matter", matter: "private" },
        { category: {}, status: {}, description: {}, tags: {} },
        {},
      );
      await q.start(files[0]);
      await q.mark(files[0], "done");
      await q.start(files[1]);
      await q.mark(files[1], { id: "doc", digest: "proof", destination: "private" });
      await q.start(files[2]);
    });
    await page.reload();
    const result = await page.evaluate(async () => {
      const lib = await import("/module.js");
      const q = await lib.recovery("user:firm");
      const { files, details, pending } = await q.restore();
      await q.start(files[0], Object.values(pending)[0]);
      const blocked = await q.start(files[1]).then(
        () => false,
        () => true,
      );
      await q.start(files[2]);
      const cross = await lib.recovery("other:firm").then(
        () => false,
        () => true,
      );
      const db = await new Promise((resolve) => {
        const r = indexedDB.open("legalos-filing-v1");
        r.onsuccess = () => resolve(r.result);
      });
      const read = () =>
        new Promise((resolve) => {
          const r = db.transaction("queue").objectStore("queue").getAll();
          r.onsuccess = () => resolve(r.result);
        });
      const packets = await read();
      const clear =
        packets.some((p) => new TextDecoder().decode(p.data).includes("private")) ||
        JSON.stringify(sessionStorage).includes("private");
      await new Promise((resolve) => {
        const tx = db.transaction("queue", "readwrite");
        tx.objectStore("queue").put(packets[0], q.id + ":manifest");
        tx.oncomplete = resolve;
      });
      const tamper = await q.restore().then(
        () => false,
        () => true,
      );
      db.close();
      lib.forgetAllRecovery();
      return [
        await Promise.all(files.map((f) => f.text())),
        details.matter,
        Object.values(pending)[0].digest,
        blocked,
        cross,
        clear,
        tamper,
        lib.hasRecovery("user:firm"),
      ];
    });
    assert.deepEqual(result, [
      ["two", "three", "four"],
      "private",
      "proof",
      true,
      true,
      false,
      true,
      false,
    ]);
    assert.equal(
      await page.evaluate(async () => {
        const lib = await import("/module.js");
        const q = await lib.recovery("new", true);
        await q.save(
          [new File(["sample"], "proof.txt")],
          { scope: "general" },
          { category: {}, description: {}, tags: {}, status: {} },
          {},
        );
        const now = Date.now();
        Date.now = () => now + 13 * 3600000;
        const expired = await q.restore().then(
          () => false,
          () => true,
        );
        await lib.purgeExpired();
        return expired;
      }),
      true,
    );
    const batchCheck = await page.evaluate(async () => {
      const lib = await import("/module.js");
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("legalos-filing-v1");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const count = (id) =>
        new Promise((resolve, reject) => {
          const request = db
            .transaction("queue")
            .objectStore("queue")
            .count(IDBKeyRange.bound(id + ":", id + ":\uffff"));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const files = Array.from({ length: 130 }, (_, i) => new File([String(i)], "same.txt"));
      const fields = { category: {}, description: {}, tags: {}, status: {} };
      const save = (q, progress) => q.save(files, { scope: "general" }, fields, {}, progress);
      const good = await lib.recovery("good", true);
      const checkpoints = [];
      await save(good, (n) => checkpoints.push(n));
      const initial = await count(good.id);
      await good.start(files[65]);
      await good.mark(files[65], "done");
      const remaining = await count(good.id);
      const broken = await lib.recovery("broken", true);
      const rejected = await save(broken, () => {
        throw Error("interrupted");
      }).then(
        () => false,
        () => true,
      );
      const orphaned = await count(broken.id);
      const restored = await (await lib.recovery("good")).restore();
      const result = [
        checkpoints,
        initial,
        remaining,
        rejected,
        orphaned,
        lib.hasRecovery("broken"),
        restored.files.length,
        await restored.files[65].text(),
      ];
      db.close();
      lib.forgetAllRecovery();
      return result;
    });
    assert.deepEqual(batchCheck, [[64, 128], 261, 260, true, 0, false, 129, "66"]);
    if (process.env.LEGALOS_SCALE_TEST === "1") {
      const start = Date.now();
      await page.evaluate(async () => {
        const lib = await import("/module.js");
        const q = await lib.recovery("scale", true);
        const files = Array.from(
          { length: 15000 },
          (_, i) => new File(["synthetic " + i], "record.txt", { lastModified: 42 }),
        );
        await q.save(
          files,
          { scope: "matter", matter: "scale" },
          { category: {}, description: {}, tags: {}, status: {} },
          {},
        );
      });
      await page.reload();
      const restored = await page.evaluate(async () => {
        const lib = await import("/module.js");
        const q = await lib.recovery("scale");
        const { files, details } = await q.restore();
        for (let i = 0; i < files.length; i += 64) {
          const texts = await Promise.all(files.slice(i, i + 64).map((file) => file.text()));
          if (texts.some((text, n) => text !== "synthetic " + (i + n)))
            throw Error("Incorrect restored bytes");
        }
        lib.forgetAllRecovery();
        return [files.length, details.matter];
      });
      assert.deepEqual(restored, [15000, "scale"]);
      console.log(
        "15,000 encrypted browser files saved, reloaded and compared in ms",
        Date.now() - start,
      );
    }
    console.log(
      "Chromium reload, completed exclusion, uncertain creation, digest, scope, tampering and sign-out passed",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
