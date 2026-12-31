import { it, expect } from "vitest";
import { secureResponse } from "./secure-response";
it("keeps private pages out of caches without losing cookies or existing policy", async () => {
  const response = secureResponse(
    new Response("private", {
      status: 403,
      headers: [
        ["content-type", "text/html; charset=utf-8"],
        ["set-cookie", "a=1"],
        ["set-cookie", "b=2"],
        ["content-security-policy", "frame-ancestors 'none'"],
      ],
    }),
  );
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
  expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(response.headers.get("content-security-policy")).toContain("base-uri 'self'");
  expect(await response.text()).toBe("private");
});
it("preserves redirects with immutable headers", () => {
  const r = secureResponse(Response.redirect("https://example.org/"));
  expect(r.headers.get("location")).toBe("https://example.org/");
  expect(r.headers.get("referrer-policy")).toBe("no-referrer");
  expect(r.headers.get("x-content-type-options")).toBe("nosniff");
});
