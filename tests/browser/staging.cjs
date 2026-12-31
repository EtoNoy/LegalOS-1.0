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
    const headers = (await fetch(host + "/__staging/health")).headers;
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    assert.match(headers.get("content-security-policy"), /frame-ancestors .none./);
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
    await page.waitForLoadState("networkidle");
    const scene = page.locator(".entry-scene");
    const card = page.locator(".entry-panel");
    const position = () => scene.evaluate((el) => el.style.getPropertyValue("--dx"));
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const box = await card.boundingBox();
      assert.ok(Math.abs(box.y + box.height / 2 - 450) < 2);
      assert.ok(Math.abs(box.x + box.width / 2 - width / 2) < 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.LOGIN_CAPTURE)
        await page.screenshot({ path: "/tmp/login150-" + width + ".png" });
    }
    const initial = await card.boundingBox();
    await page.mouse.move(20, 400);
    const left = await position();
    await page.mouse.move(1410, 400);
    const right = await position();
    assert.ok(Number(left) < 0 && Number(right) > 0);
    assert.deepEqual(await card.boundingBox(), initial);
    await page.getByLabel("Pause animation").click();
    const frozen = await position();
    await page.mouse.move(10, 10);
    assert.equal(await position(), frozen);
    await page.getByLabel("Play animation").click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.mouse.move(100, 100);
    assert.equal(await position(), frozen);
    assert.ok(await page.getByLabel("Pause animation").isHidden());
    const touch = await browser.newContext({
      hasTouch: true,
      viewport: { width: 375, height: 700 },
    });
    await touch.addCookies([cookie]);
    const phone = await touch.newPage();
    await phone.route("**/*", (route) =>
      route
        .request()
        .url()
        .startsWith(host + "/")
        ? route.continue()
        : route.abort(),
    );
    await phone.goto(host + "/auth", { waitUntil: "networkidle" });
    await phone.getByLabel("Show password").tap();
    await phone.getByLabel("Hide password").waitFor();
    assert.equal(
      await phone.locator(".entry-scene").evaluate((el) => el.style.getPropertyValue("--dx")),
      "",
    );
    await touch.close();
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
