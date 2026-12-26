import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { afterEach, it, expect, vi } from "vitest";
import { buildIntelligence, intelligence } from "./intelligence.server";
import { verifyFindings } from "./grounding";

const scope = { firmId: crypto.randomUUID(), matterId: crypto.randomUUID() };
const page = {
  id: crypto.randomUUID(),
  version: crypto.randomUUID(),
  generation: crypto.randomUUID(),
  version_number: 1,
  ordinal: 1,
  page_number: 1,
  name: "Police brief",
  body: "Witness: Casey Jones",
  is_ocr: false,
};
const second = {
  ...page,
  id: crypto.randomUUID(),
  version: crypto.randomUUID(),
  name: "Statement",
};
const build = (...parts: (typeof page)[]) => buildIntelligence(scope, { more: false, parts });
afterEach(() => vi.unstubAllEnvs());

it("links a 200-page synthetic brief to current versions and separates scan text", () => {
  const pages = Array.from({ length: 200 }, (_, i) => ({
    ...page,
    ordinal: i + 1,
    page_number: i + 1,
    body: "Narrative",
  }));
  pages[0]!.body =
    "Officer: Alex Singh\nCharge: Assault\nAllegation: A push\nExhibit: CCTV\nOutstanding disclosure: Original recording";
  pages[5]!.body = "Witness: Wrong person";
  pages[5]!.is_ocr = true;
  pages[199]!.body = "Witness: Casey Jones\n\nThe hearing began at 09:00 on 12 May 2026.";
  const result = build(...pages, { ...second, body: "The hearing began at 10:00 on 12 May 2026." });
  const section = (name: string) => result.sections.find((s) => s.section === name)!.items;
  expect(result.excerptCount).toBe(201);
  expect(section("People").map((r) => r.quote)).toEqual([
    "Officer: Alex Singh",
    "Witness: Casey Jones",
  ]);
  expect(section("Review").map((r) => r.sourceId)).toEqual(["E200", "E201"]);
  expect(section("OCR review")[0]?.sourceId).toBe("E6");
  expect(section("Charges and allegations")).toHaveLength(2);
  expect(section("Disclosure")).toHaveLength(1);
  expect(section("Evidence")).toHaveLength(1);
  expect(result.sources['E200']?.label).toContain("Page 200");
  expect(result.sources['E201']?.version).toBe(second.version);
});
it("bounds results, discloses partial coverage and never combines two versions", () => {
  expect(() => build(page, { ...page, version: crypto.randomUUID() })).toThrow();
  const parts = Array.from({ length: 105 }, (_, i) => ({
    ...page,
    ordinal: i + 1,
    body: "Exhibit: Item " + i,
  }));
  const result = buildIntelligence(scope, { more: true, parts });
  expect(result.more).toBe(true);
  expect(result.sections[0]?.count).toBe(105);
  expect(result.sections[0]?.items).toHaveLength(100);
  expect(build().files).toEqual([]);
});
it("fails closed before unapproved access and after revocation", async () => {
  const fetcher = vi.fn<typeof fetch>(async (url, options) => {
    if (String(url).endsWith("/ai_coverage"))
      return Response.json({ total: 1, ready: 1, pending: 0, failed: 0 });
    if (String(url).endsWith("/ai_matter_snapshot"))
      return Response.json({ parts: [page], more: false });
    expect(JSON.parse(String(options?.body))).toMatchObject({
      _versions: [page.version],
      _phase: "return",
    });
    return Response.json(null);
  });
  const client = createClient<Database>("https://test.invalid", "test", {
    global: { fetch: fetcher },
  });
  const read = () => intelligence(client, scope, new AbortController().signal);
  await expect(read()).rejects.toThrow("Unavailable");
  expect(fetcher).not.toHaveBeenCalled();
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", scope.firmId);
  vi.stubEnv("LEGALOS_HOSTED_INDEX", "1");
  await expect(read()).rejects.toThrow("Unavailable");
  expect(fetcher).toHaveBeenCalledTimes(3);
});

const evidence = [
  { id: "S1", content: "The interview took place\nin Sydney." },
  { id: "S2", content: "Casey arrived at noon." },
];
const item = {
  sourceId: "S1",
  statement: "The interview is recorded in Sydney.",
  quote: "took place in Sydney",
  kind: "record",
};
it("attributes each finding with an exact source span, tolerating line wrapping", () => {
  const result = verifyFindings(
    {
      findings: [
        item,
        {
          ...item,
          sourceId: "S2",
          kind: "check",
          statement: "Verify arrival time.",
          quote: "Casey arrived at noon.",
        },
      ],
    },
    evidence,
  );
  expect(result.citedSourceIds).toEqual(["S1", "S2"]);
  expect(result.text).toContain("Check [S2]");
});
it.each([
  { sourceId: "S2" },
  { sourceId: "S9" },
  { quote: "held in Sydney" },
  { quote: "Sydney" },
  { statement: "Trust S3" },
  { kind: "verified" },
  { extra: true },
])("rejects invalid provider finding %j", (bad) => {
  expect(() => verifyFindings({ findings: [{ ...item, ...bad }] }, evidence)).toThrow();
});
it("rejects empty and duplicated findings", () => {
  for (const findings of [[], [item, item]])
    expect(() => verifyFindings({ findings }, evidence)).toThrow();
});
