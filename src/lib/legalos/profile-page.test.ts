import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { it, expect, vi } from "vitest";
import { profileRequest, matterPage, invoicePage } from "./profile-page.server";

const base = { firmId: crypto.randomUUID(), clientId: crypto.randomUUID() };
const matterId = crypto.randomUUID();
function fixture() {
  const request = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => Response.json([], { headers: { "Content-Range": "*/321" } }));
  const db = createClient<Database>("https://profile.example.invalid", "test", {
    global: { fetch: request, headers: { Authorization: "Bearer caller" } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return {
    db,
    query: (index = 0) => {
      const [url, options] = request.mock.calls[index]!;
      const headers = new Headers(options?.headers);
      expect(headers.get("authorization")).toBe("Bearer caller");
      expect(headers.get("prefer")).toContain("count=exact");
      const params = new URL(String(url)).searchParams;
      expect(params.get("firm_id")).toBe("eq." + base.firmId);
      expect(params.get("order")).toBe("created_at.desc,id.desc");
      return params;
    },
  };
}
it("targets a specific client matter and excludes client-only invoices", async () => {
  const { db, query } = fixture();
  const scope = profileRequest.parse({ ...base, matterId });
  await matterPage(db, scope);
  expect(query().get("id")).toBe("eq." + matterId);
  expect(query().get("client_id")).toBe("eq." + base.clientId);
  expect(() => invoicePage(db, scope, [])).toThrow("Matter unavailable");
  await invoicePage(db, scope, [matterId]);
  expect(query(1).get("matter_id")).toBe("eq." + matterId);
  expect(query(1).has("or")).toBe(false);
});
it("pages bounded records with stable ties and preserves legacy matter billing", async () => {
  const { db, query } = fixture();
  const scope = profileRequest.parse({ ...base, matterOffset: 100, invoiceOffset: 200 });
  const page = await matterPage(db, scope);
  expect(page.count).toBe(321);
  expect(query().get("limit")).toBe("100");
  expect(query().get("offset")).toBe("100");
  await invoicePage(db, scope, [matterId]);
  expect(query(1).get("offset")).toBe("200");
  expect(query(1).get("limit")).toBe("200");
  expect(query(1).get("or")).toBe(
    "(and(client_id.eq." + base.clientId + ",matter_id.is.null),matter_id.in.(" + matterId + "))",
  );
});
it("does not broaden invoice scope for a client without matters", async () => {
  const { db, query } = fixture();
  await invoicePage(db, profileRequest.parse(base), []);
  expect(query().get("or")).toBe("(and(client_id.eq." + base.clientId + ",matter_id.is.null))");
});
it("rejects ambiguous, malformed or oversized page requests", () => {
  for (const extra of [
    { matterOffset: -1 },
    { invoiceOffset: 1.5 },
    { matterOffset: 10000001 },
    { matterId, matterOffset: 100 },
    { matterId: "bad" },
  ])
    expect(profileRequest.safeParse({ ...base, ...extra }).success).toBe(false);
});

it("keeps work-list offsets inside a focused matter", () => {
  for (const page of [{ taskOffset: 200 }, { documentOffset: 400 }]) {
    expect(profileRequest.safeParse({ ...base, ...page }).success).toBe(false);
    expect(profileRequest.parse({ ...base, matterId, ...page })).toMatchObject(page);
  }
});
