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
  expect(result.sources["E200"]?.label).toContain("Page 200");
  expect(result.sources["E201"]?.version).toBe(second.version);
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

it("uses source-backed stored relationships without treating scans as facts", () => {
  const body = "Alice Smith represents Casey Jones.";
  const claim = {
    subject: "Alice Smith",
    predicate: "represents",
    object: "Casey Jones",
    quote: body,
  };
  const source = { ...page, body, claims: [claim] };
  expect(build(source).sections[0]).toMatchObject({
    section: "Relationships",
    items: [{ sourceId: "E1", quote: body }],
  });
  expect(build({ ...source, is_ocr: true }).sections.map((s) => s.section)).toEqual(["OCR review"]);
  expect(() => build({ ...source, body: "Changed" })).toThrow("Missing claim source");
  const forged = { ...source, claims: [{ ...claim, subject: "Bob Smith" }] };
  expect(() => build(forged)).toThrow("Mismatched link");
  expect(() => build(page, { ...page, generation: crypto.randomUUID(), ordinal: 2 })).toThrow(
    "Mixed index",
  );
});
it("reads persistent labels and keeps dates out of people", () => {
  const source = {
    ...page,
    body: "Hearing date: Tuesday",
    claims: [
      {
        subject: null,
        predicate: "hearing date",
        object: "Tuesday",
        quote: "Hearing date: Tuesday",
      },
    ],
  };
  expect(build(source).sections[0]?.section).toBe("Document details");
});
it.each(["Paid $900", "Paid $10", "Paid $100.01", "Paid on 12/03/2026", "Paid \u202e$100.00"])(
  "blocks unsupported or misleading text %s",
  (statement) => {
    const quote = "Paid $100.00 on 03/12/2026";
    const verify = (text: string) =>
      verifyFindings({ findings: [{ ...item, statement: text, quote }] }, [
        { id: "S1", content: quote },
      ]);
    expect(() => verify(statement)).toThrow();
    expect(verify(quote).text).toContain(quote);
  },
);
it.each([
  ["100.00 paid", "9100.00 paid"],
  ["Amount 10", "Amount 10.99"],
])("rejects a quote cutting a number: %s", (quote, content) => {
  expect(() => verifyFindings({ findings: [{ ...item, quote }] }, [{ id: "S1", content }])).toThrow(
    "Unmatched quotation",
  );
});
