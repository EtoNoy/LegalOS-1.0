import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { disclosurePage, disclosurePageInput } from "./disclosure-page.server";
const scope = disclosurePageInput.parse({
  firmId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  offset: 100,
  today: "2026-12-20",
  view: "overdue",
});
function fixture() {
  const request = vi.fn<typeof fetch>(async (url, options) => {
    const params = new URL(String(url)).searchParams;
    const count = params.has("due_on")
      ? 101
      : params.get("status") === "eq.received"
        ? 50
        : params.has("status")
          ? 150
          : 300;
    return new Response(options?.method === "HEAD" ? null : '[{"title":"Request"}]', {
      headers: { "Content-Range": "*/" + count, "Content-Type": "application/json" },
    });
  });
  const db = createClient<Database>("https://example.invalid", "test", {
    global: { fetch: request },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { request, db };
}
it("counts all requests separately from the overdue page under the same scope", async () => {
  const { request, db } = fixture();
  const result = await disclosurePage(db, scope);
  expect(result.matched).toBe(101);
  expect(result.summary).toEqual({ total: 300, outstanding: 150, received: 50, overdue: 101 });
  expect(request).toHaveBeenCalledTimes(4);
  for (const [url] of request.mock.calls) {
    const params = new URL(String(url)).searchParams;
    expect(params.get("firm_id")).toBe("eq." + scope.firmId);
    expect(params.get("matter_id")).toBe("eq." + scope.matterId);
  }
  const page = new URL(String(request.mock.calls[0]![0])).searchParams;
  expect(page.get("offset")).toBe("100");
  expect(page.get("limit")).toBe("100");
  expect(page.get("status")).toBe("in.(requested,part_received)");
  expect(page.get("due_on")).toBe("lt." + scope.today);
  expect(page.get("order")).toBe("due_on.asc.nullslast,requested_on.desc,created_at.desc,id.desc");
});
it("rejects unavailable counts instead of reporting false zeros", async () => {
  const { request, db } = fixture();
  request.mockResolvedValueOnce(Response.json([]));
  await expect(disclosurePage(db, scope)).rejects.toThrow("unavailable");
});
it("checks page bounds and calendar date", () => {
  for (const change of [{ offset: -1 }, { view: "bad" }, { today: "2026-02-30" }])
    expect(disclosurePageInput.safeParse({ ...scope, ...change }).success).toBe(false);
});
