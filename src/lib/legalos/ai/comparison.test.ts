import { it, expect, vi } from "vitest";
import { compareSources } from "./comparison";
import { rank } from "./extraction";
import { indexedSearch } from "./indexed.server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const firmId = crypto.randomUUID(),
  matterId = crypto.randomUUID();
function document(id: string, text: string) {
  return {
    file: { firmId, matterId, documentId: id, versionId: id, name: id, filename: "record.txt" },
    lines: [text],
  };
}
const entry = (time: string, date = "12 May") =>
  "The interview began at " + time + " on " + date + ".";
it("keeps different sources in the evidence set and highlights discrepant times", () => {
  const hits = rank(
    [
      document("a", (entry("09:00") + " interview ".repeat(90)).repeat(10)),
      document("b", entry("09:45")),
    ],
    "interview",
    2,
  );
  expect(hits.map((h) => h.source.documentId)).toEqual(["a", "b"]);
  const comparison = compareSources(hits);
  expect(comparison[0]?.conflict).toBe(true);
  expect(comparison[0]?.entries.map((e) => e.sourceId)).toEqual(["S1", "S2"]);
});
it("normalizes clock formats and excludes different days and repeated passages from one source", () => {
  const compare = (b: string, id = "b") =>
    compareSources(rank([document("a", entry("13:00")), document(id, b)], "interview"));
  expect(compare(entry("1:00 pm"))[0]?.conflict).toBe(false);
  expect(compare(entry("09:00", "13 May"))).toEqual([]);
  expect(compare(entry("09:00"), "a")).toEqual([]);
});
it("checks current versions under the requested matter before returning hosted hits", async () => {
  const id = crypto.randomUUID(),
    version = crypto.randomUUID();
  const result = {
    id,
    generation: crypto.randomUUID(),
    version,
    version_number: 1,
    body: "Evidence",
    ordinal: 1,
  };
  const request = vi.fn<typeof fetch>(async (url) => {
    if (String(url).includes("/functions/v1/")) return Response.json([result]);
    const params = new URL(String(url)).searchParams;
    expect(params.get("firm_id")).toBe("eq." + firmId);
    expect(params.get("matter_id")).toBe("eq." + matterId);
    return Response.json([{ id, name: "Note", current_version_id: version }]);
  });
  const db = createClient<Database>("https://test.invalid", "test", {
    global: { fetch: request },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const run = () => indexedSearch(db, firmId, matterId, "Evidence", new AbortController().signal);
  expect((await run())[0]?.source.documentVersionId).toBe(version);
  result.version = crypto.randomUUID();
  await expect(run()).rejects.toThrow("Source changed");
});

it("compares only the same invoice and currency, retaining the exact quotes", () => {
  const comparison = compareSources(
    rank(
      [
        document("a", "Invoice INV-7 total: AUD $1,200.00. Invoice INV-7 due on 5 July 2026."),
        document("b", "Invoice #INV-7 totals A$1200. Invoice INV-7 is due 6 July 2026."),
        document("c", "Invoice INV-8 total: AUD $700. Invoice INV-7 total: $900."),
      ],
      "invoice",
    ),
  );
  expect(comparison.map((g) => [g.kind, g.conflict])).toEqual([
    ["due dates", true],
    ["totals", false],
  ]);
  expect(comparison[0]?.entries[0]?.quote).toBe("Invoice INV-7 due on 5 July 2026");
  expect(comparison[1]?.entries).toHaveLength(2);
});
it("excludes invalid dates and never guesses missing years", () => {
  for (const other of ["31 February 2026", "12 May 2026"]) {
    const hits = rank(
      [
        document("a", entry("10:30", other)),
        document("b", entry("09:00", other.startsWith("31") ? other : "12 May")),
      ],
      "interview",
    );
    expect(compareSources(hits)).toEqual([]);
  }
});
it("flags invoice total differences without rounding cents", () => {
  expect(
    compareSources(
      rank(
        [
          document("a", "Invoice 52 total: AUD 20.01"),
          document("b", "Invoice 52 total: AUD 20.00"),
        ],
        "invoice",
      ),
    )[0]?.conflict,
  ).toBe(true);
});
