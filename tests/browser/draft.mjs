import { build } from "vite";
import tailwind from "@tailwindcss/vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
const dir = process.cwd() + "/tests/browser/draft";
const out = await build({
  root: dir,
  configFile: false,
  plugins: [tailwind()],
  logLevel: "error",
  resolve: {
    alias: [
      {
        find: /^(@tanstack\/react-(start|router)|\.\/firm-context|@\/lib\/legalos\/(ai\/search|drafts|firm)\.functions)$/,
        replacement: dir + "/mock.ts",
      },
      { find: "@", replacement: process.cwd() + "/src" },
    ],
  },
  oxc: { jsx: { runtime: "automatic" } },
  build: { write: false, minify: false },
});
const files = new Map(out.output.map((x) => ["/" + x.fileName, x.code ?? x.source]));
const server = createServer((req, res) => {
  if (!files.has(req.url)) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader(
    "Content-Type",
    req.url.endsWith("js") ? "text/javascript" : req.url.endsWith("css") ? "text/css" : "text/html",
  );
  res.end(files.get(req.url));
}).listen(0, "127.0.0.1");
await once(server, "listening");
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
    [768, 1024],
  ]) {
    const p = await browser.newPage({ viewport: { width, height } });
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:" + server.address().port + "/index.html");
    const click = (name) => p.getByRole("button", { name, exact: true }).click();
    const el = p.locator(".continuous .tiptap");
    await el.waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await el.click();
    await p.keyboard.press("Control+f");
    await p.getByLabel("Find text").fill("Paragraph 900");
    await click("Find next");
    assert.equal(await p.locator(".draft-hit").count(), 1);
    await p.waitForFunction(() => document.querySelector(".draft-scroll").scrollTop > 0);
    await click("Layout");
    await p.getByLabel("Paper size").selectOption("Legal");
    await p.getByLabel("Orientation").selectOption("Landscape");
    await click("Fit page");
    const box = p.getByLabel("Go to page");
    await box.fill("3");
    await box.press("Enter");
    await p.waitForFunction(() => document.querySelector(".draft-scroll").scrollTop > 0);
    assert.equal(await box.inputValue(), "3");
    assert(
      await p.evaluate(() => {
        const el = document.querySelector(".draft-scroll");
        const sheets = document.querySelectorAll(".sheet");
        return (
          el.scrollWidth <= el.clientWidth + 1 &&
          sheets.length > 45 &&
          sheets[2].offsetTop > sheets[1].offsetTop &&
          document.querySelector(".tiptap p:last-child").getBoundingClientRect().top >
            sheets[40].getBoundingClientRect().top
        );
      }),
    );
    await click("Continuous");
    await click("Focus mode");
    await p.keyboard.press("Escape");
    await click("Home");
    await p.getByTitle("Document statistics").click();
    await p.getByRole("dialog").waitFor();
    await click("Close");
    await p.getByText("Saved · v2").waitFor();
    if (width === 1366) {
      const download = p.waitForEvent("download");
      await click("Word");
      assert.equal((await download).suggestedFilename(), "Advice.docx");
      const pdf = await p.pdf({ preferCSSPageSize: true });
      const text = execFileSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf-8" });
      const info = execFileSync("pdfinfo", ["-"], { input: pdf, encoding: "utf-8" });
      console.log(info.match(/Page size:.*/)?.[0], info.match(/Pages:.*/)?.[0]);
      assert.ok(Number(info.match(/Pages:\s+(\d+)/)?.[1]) >= 50);
      assert.match(info, /Page size:\s+1008(?:\.\d+)? x 612(?:\.\d+)?/);
      assert.deepEqual(
        [...text.matchAll(/Paragraph (\d+)/g)].map((m) => Number(m[1])),
        Array.from({ length: 900 }, (_, i) => i + 1),
      );
    }
    await click("Review");
    await click("Track Changes");
    await el.locator("p").first().click();
    await p.keyboard.press("Home");
    await p.keyboard.type("Proposed ");
    await click("Reject");
    assert(!(await el.innerText()).includes("Proposed"));
    await click("Stop tracking");
    await click("Review");
    await click("New comment");
    await p.getByLabel("New comment", { exact: true }).fill("Private review text");
    await click("Post comment");
    await click("References");
    await click("Footnotes");
    await p.getByLabel("Footnote text", { exact: true }).fill("Printed note text");
    await click("Insert footnote");
    await el.locator(".document-notes").waitFor();
    await click("File");
    await click("Inspect document");
    await p.getByText("Open comments · 1", { exact: true }).waitFor();
    await p.getByText("Footnotes · 1", { exact: true }).waitFor();
    if (width === 1366) {
      const reviewedPdf = await p.pdf({ preferCSSPageSize: true });
      const printed = execFileSync("pdftotext", ["-", "-"], {
        input: reviewedPdf,
        encoding: "utf8",
      });
      assert.match(printed, /Printed note text/);
      assert.doesNotMatch(printed, /Private review text|Proposed/);
    }
    await click("Home");
    await el.locator("p").last().click();
    await p.getByLabel("Paragraph style").selectOption("1");
    await click("References");
    await click("Table of contents");
    await click("Insert at start");
    await click("Legal");
    const target = p.locator(".auto-contents button").first();
    await p.waitForFunction(
      () => Number(document.querySelector(".auto-contents button")?.dataset.sheet) > 40,
    );
    const pageNumber = Number(await target.getAttribute("data-sheet"));
    await target.click();
    await p.waitForFunction(
      (n) => Math.abs(Number(document.querySelector('input[name="page"]').value) - n) <= 1,
      pageNumber,
    );
    console.log("Heading reached on sheet", pageNumber);
    assert.deepEqual(errors, []);
    console.log("Passed", width, height);
    await p.close();
  }
} finally {
  await browser?.close();
  server.close();
}
