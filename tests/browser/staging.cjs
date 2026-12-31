const { chromium } = require("playwright-core");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { randomBytes } = require("node:crypto");
const assert = require("node:assert/strict");
const { commit } = require("../../.output/staging.json");
const code = randomBytes(32).toString("hex");
async function run() {
  const server = spawn(process.execPath, ["scripts/staging/start.mjs"], {
    env: {
      ...process.env,
      RENDER_GIT_COMMIT: commit,
      STAGING_ACCESS_CODE: code,
      PORT: "0",
      RENDER: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  let browser;
  try {
    const [line] = await once(server.stdout, "data", { signal: AbortSignal.timeout(15000) });
    const host = "http://localhost:" + String(line).match(/listening on (\d+)/)[1];
    assert.deepEqual(await (await fetch(host + "/__staging/health")).json(), { commit });
    for (const path of ["/auth", "/api/enquiry", "/assets/test.js"])
      assert.equal((await fetch(host + path)).status, 401);
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(12000);
    const failures = [];
    page.on("pageerror", (err) => failures.push(err.message));
    page.on("response", (r) => {
      if (r.url().startsWith(host + "/assets/") && !r.ok()) failures.push(r.status());
    });
    await page.route("**/*", (r) =>
      r
        .request()
        .url()
        .startsWith(host + "/")
        ? r.continue()
        : r.abort(),
    );
    await page.goto(host + "/auth");
    const unlock = async (value) => {
      await page.getByLabel("Staging access code").fill(value);
      await page.getByRole("button", { name: "Continue" }).click();
    };
    await unlock("incorrect");
    await page.getByRole("alert").waitFor();
    await unlock(code);
    await page.getByText("Welcome back").waitFor();
    await page.getByText(commit.slice(0, 8), { exact: false }).waitFor();
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Show password").click();
    await page.getByLabel("Hide password").waitFor();
    const cookie = (await page.context().cookies()).find((c) => c.name === "__Host-legalosStage");
    assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite === "Lax");
    assert.equal(
      (await fetch(host + "/auth", { headers: { Cookie: cookie.name + "=" + cookie.value + "0" } }))
        .status,
      401,
    );
    await page.reload();
    await page.getByText("Welcome back").waitFor();
    assert.deepEqual(failures, []);
    console.log("Verified gate, cookie, revision, assets, hydration and reload");
  } finally {
    await browser?.close();
    server.kill();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
