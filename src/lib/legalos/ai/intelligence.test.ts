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

it("links the actual out-of-order accounts, retaining an alternative consistent date", () => {
  const third = { ...second, id: crypto.randomUUID(), version: crypto.randomUUID() };
  const result = build(
    { ...page, body: "Notice N-7 sent on 4 May 2026." },
    { ...second, body: "Notice N-7 was received on 2026-05-03." },
    { ...third, body: "Notice N-7 was received on 6 May 2026." },
  );
  expect(result.accounts.map((a) => a.date)).toEqual(["2026-05-03", "2026-05-04", "2026-05-06"]);
  expect(result.accounts.map((a) => a.disputed)).toEqual([true, false, true]);
  expect(result.accounts[0]?.related[0]?.sourceId).toBe("E1");
  expect(result.accounts[1]?.related[0]?.sourceId).toBe("E2");
  expect(result.accounts[2]?.warnings).toEqual([]);
  expect(result.accounts[0]?.missing).toBeNull();
});
it("distinguishes repeated excerpts from independent wording and excludes OCR", () => {
  const body = "Exhibit E7 collected on 29 February 2024.";
  const r = build(
    { ...page, body },
    { ...second, body },
    { ...page, ordinal: 2, body: "Exhibit E7 collected on 2 March 2024.", is_ocr: true },
  );
  expect(r.accounts).toHaveLength(1);
  expect(r.accounts[0]).toMatchObject({
    date: "2024-02-29",
    distinct: 1,
    disputed: false,
    citations: [{ sourceId: "E1" }, { sourceId: "E2" }],
  });
});
it.each([
  "Exhibit E7 collected on 29 February 2025.",
  "Exhibit E7 collected on 2026-13-02.",
  "Notice N7 received on 4 May 2026. This receipt date is disputed.",
  "Invoice 7 was possibly paid on 3 May 2026.",
  "Notice was sent on 2 May 2026.",
  "Exhibit E7 analysed on 4 May 2026?",
  "The interview started at 09:20 on 1 May 2026. This time is uncertain.",
])("rejects unsupported event %s", (body) => {
  expect(build({ ...page, body }).accounts).toEqual([]);
});
it("keeps different IDs apart and reports only a missing prerequisite in this snapshot", () => {
  const r = build(
    { ...page, body: "Exhibit A-1 collected on 2 March 2026." },
    { ...second, body: "Exhibit A-11 analysed on 1 March 2026." },
  );
  expect(r.accounts[0]).toMatchObject({ missing: "collection log", warnings: [] });
});
it.each([
  ["Exhibit A-1 collected", "Exhibit A-1 submitted", "Submission precedes collection"],
  ["Exhibit A-1 collected", "Exhibit A-1 analysed", "Analysis precedes collection"],
  [
    "Invoice 7 issued",
    "Invoice 7 was paid in full",
    "Payment recorded before issue · check prepayment",
  ],
])("checks chronology for %s", (first, secondAction, warning) => {
  const r = build(
    { ...page, body: first + " on 3 May 2026." },
    { ...second, body: secondAction + " on 2 May 2026." },
  );
  expect(r.accounts.map((a) => a.warnings)).toEqual([[warning], [warning]]);
});
it("prioritises late conflicts and preserves citations outside the section cap", () => {
  const r = build(
    ...Array.from({ length: 202 }, (_, i) => ({
      ...page,
      ordinal: i + 1,
      body: "Notice N" + i + " sent on 1 May 2026.",
    })),
    { ...second, body: "Notice N201 sent on 4 May 2026." },
  );
  expect(r.accounts).toHaveLength(200);
  expect(r.accountCount).toBe(203);
  expect(r.accounts.filter((a) => a.disputed)).toHaveLength(2);
  for (const a of r.accounts)
    for (const c of a.citations) expect(r.sources[c.sourceId]).toBeDefined();
});
it("preserves the original wording and identifies overlapping contract topics without OCR", () => {
  const body = "12. The Supplier must indemnify the Buyer for consequential loss.";
  const r = build(
    { ...page, body },
    { ...page, ordinal: 2, body },
    { ...second, body, is_ocr: true },
  );
  expect(r.clauseCount).toBe(1);
  expect(r.clauses[0]?.quote).toBe(body);
  expect(r.clauses[0]?.topics.map((t) => t.title)).toEqual(["Indemnity", "Liability"]);
  expect(r.sources["E1"]?.version).toBe(page.version);
});
it("makes room for another agreement even with more than 60 matches", () => {
  const r = build(
    ...Array.from({ length: 68 }, (_, i) => ({
      ...page,
      ordinal: i + 1,
      body: "Clause " + i + ". The Tenant must pay within 7 days.",
    })),
    { ...second, body: "The Tenant must pay within 30 days." },
  );
  expect(r.clauseCount).toBe(69);
  expect(r.clauses).toHaveLength(60);
  expect(r.clauses[1]?.sourceId).toBe("E69");
  expect(r.sources["E69"]?.version).toBe(second.version);
});
