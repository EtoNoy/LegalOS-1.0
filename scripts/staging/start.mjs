import { createServer } from "node:http";
import { readFileSync, readdirSync, createReadStream } from "node:fs";
import { extname, relative } from "node:path";
import { createHmac, timingSafeEqual } from "node:crypto";

const { commit, url, key } = JSON.parse(readFileSync(".output/staging.json", "utf8"));
const secret = process.env.STAGING_ACCESS_CODE;
if (
  !secret ||
  secret.length < 32 ||
  !/^[a-f0-9]{40}$/.test(commit) ||
  commit !== process.env.RENDER_GIT_COMMIT
)
  throw Error("Missing staging access code or revision mismatch");
delete process.env.STAGING_ACCESS_CODE;
process.env.SUPABASE_URL = url;
process.env.SUPABASE_PUBLISHABLE_KEY = key;
const { middleware } = await import("../../.output/server/index.mjs");

const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".ico": "image/x-icon",
  ".txt": "text/plain",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".json": "application/json",
};
const assets = new Set(
  readdirSync(".output/public", { recursive: true, withFileTypes: true })
    .filter((x) => x.isFile())
    .map((x) => "/" + relative(".output/public", x.parentPath + "/" + x.name)),
);
if (![...assets].some((path) => path.startsWith("/assets/") && path.endsWith(".js")))
  throw Error("Missing client assets");
const sign = (value) => createHmac("sha256", secret).update(value).digest("hex");
const equal = (a, b) =>
  timingSafeEqual(Buffer.from(sign("compare:" + a)), Buffer.from(sign("compare:" + b)));
const cookieName = "__Host-legalosStage";
function admitted(req) {
  const token = req.headers.cookie?.match(
    /(?:^|;\s*)__Host-legalosStage=(\d{13})\.([a-f0-9]{64})(?:;|$)/,
  );
  return token && Number(token[1]) > Date.now() && equal(token[2], sign("session:" + token[1]));
}
function login(res, failed) {
  res.writeHead(failed ? 403 : 200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  });
  res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LegalOS staging</title>
 <style>body{margin:0;background:radial-gradient(ellipse at 88% 110%,#69422d,#101719 65%);color:#fff7ea;min-height:100dvh;display:grid;place-items:center;font:16px system-ui}main{max-width:24rem;margin:24px}h1{font:44px Georgia;margin:16px 0}small{color:#efbd8b;letter-spacing:.12em}input,button{display:block;box-sizing:border-box;padding:14px;border-radius:9px;width:100%;font:inherit;margin:12px 0;border:0}button{cursor:pointer;background:#efbd8b}p{line-height:1.6;color:#ddd}</style>
 <main><small>STAGING · ${commit.slice(0, 8)}</small><h1>LegalOS.</h1><p>For synthetic matters only. Enter the staging code from Render, then sign in with your test account.</p>
 ${failed ? '<p role="alert">Check the access code and try again.</p>' : ""}
 <form method="post" action="/__staging/unlock"><label>Staging access code<input type="password" autocomplete="off" name="code" required maxlength="256"></label><button>Continue</button></form></main></html>`);
}
const server = createServer(async (req, res) => {
  try {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    res.setHeader("Referrer-Policy", "no-referrer");
    const path = req.url.split("?")[0];
    const read = req.method === "GET" || req.method === "HEAD";
    if (read && path === "/__staging/health") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ commit }));
    }
    if (req.method === "POST" && path === "/__staging/unlock") {
      if (
        req.headers["content-type"] !== "application/x-www-form-urlencoded" ||
        req.headers["sec-fetch-site"] === "cross-site"
      )
        return res.writeHead(403).end();
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) return res.writeHead(413).end();
      }
      if (!equal(new URLSearchParams(body).get("code") ?? "", secret)) return login(res, true);
      const expires = String(Date.now() + 28800000);
      return res
        .writeHead(303, {
          Location: "/auth",
          "Set-Cookie":
            cookieName +
            "=" +
            expires +
            "." +
            sign("session:" + expires) +
            "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=28800",
        })
        .end();
    }
    if (!admitted(req)) {
      if (read && req.headers.accept?.includes("text/html")) return login(res, false);
      return res.writeHead(401).end();
    }
    if (read && path === "/__staging/revision") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ commit }));
    }
    if (read && assets.has(path)) {
      res.setHeader("Content-Type", mime[extname(path)] ?? "application/octet-stream");
      return createReadStream(".output/public" + path)
        .on("error", () => res.destroy())
        .pipe(res);
    }
    if (path.startsWith("/assets/")) return res.writeHead(404).end();
    // Never pass the gate cookie to app routes or downstream services.
    if (req.headers.cookie)
      req.headers.cookie = req.headers.cookie
        .split(";")
        .filter((x) => !x.trim().startsWith(cookieName + "="))
        .join(";");
    return await middleware(req, res);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.listen(Number(process.env.PORT ?? 10000), process.env.RENDER ? "0.0.0.0" : "127.0.0.1", () =>
  console.log("Staging listening on " + server.address().port),
);
