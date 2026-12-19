import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { partyPage, partyPageInput } from "./party-page.server";
const scope = {
  firmId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  role: "witness",
  name: "M_100%",
  offset: 200,
};
const person = {
  id: crypto.randomUUID(),
  name: "M_100%",
  role: "witness",
  notes: null,
  created_at: "2026-12-20",
};
function fixture() {
  const request = vi.fn<typeof fetch>();
  const db = createClient<Database>("https://example.invalid", "test", {
    global: { fetch: request },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { request, run: () => partyPage(db, partyPageInput.parse(scope)) };
}
it("preserves scope, filters and order beyond 200 people, including on legacy schemas", async () => {
  const { request, run } = fixture();
  request
    .mockResolvedValueOnce(
      Response.json({ code: "42703", message: "missing email" }, { status: 400 }),
    )
    .mockResolvedValueOnce(
      Response.json([person], { headers: { "Content-Range": "200-200/201" } }),
    );
  expect(await run()).toEqual({
    total: 201,
    records: [{ ...person, email: null, phone: null }],
  });
  for (const [url, init] of request.mock.calls) {
    const params = new URL(String(url)).searchParams;
    expect(params.get("firm_id")).toBe("eq." + scope.firmId);
    expect(params.get("matter_id")).toBe("eq." + scope.matterId);
    expect(params.get("order")).toBe("created_at.desc,id.desc");
    expect(params.get("role")).toBe("eq.witness");
    expect(params.get("name")).toBe("ilike.%M\\_100\\%%");
    expect(params.get("offset")).toBe("200");
    expect(params.get("limit")).toBe("50");
    expect(new Headers(init?.headers).get("prefer")).toContain("count=exact");
  }
});
it("does not retry a permission failure as a legacy contact lookup", async () => {
  const { request, run } = fixture();
  request.mockResolvedValueOnce(
    Response.json({ code: "42501", message: "denied" }, { status: 403 }),
  );
  await expect(run()).rejects.toThrow("People unavailable");
  expect(request).toHaveBeenCalledTimes(1);
});
it("validates offsets, wildcard inputs and roles", () => {
  for (const changes of [{ name: "*" }, { offset: -1 }, { offset: 1.1 }, { role: "random" }])
    expect(partyPageInput.safeParse({ ...scope, ...changes }).success).toBe(false);
});
