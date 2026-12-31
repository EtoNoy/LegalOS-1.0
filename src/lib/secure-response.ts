// Preserve streaming bodies, redirects and all Set-Cookie fields.
export function secureResponse(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  if (/^text\/html\b/i.test(headers.get("content-type") ?? "")) {
    headers.set("Cache-Control", "private, no-store");
    headers.append("Content-Security-Policy", "object-src 'none'; base-uri 'self'");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
