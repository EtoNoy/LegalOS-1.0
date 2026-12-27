import { it, expect, vi } from "vitest";
import { analyseSources, compareSources } from "./comparison";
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
    page_number: null as number | null,
    is_ocr: false,
    opening: { kind: "Witness statement", reference: "TEST-420", page: 1, ocr: true },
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
  expect((await run())[0]?.source.heading).toBe("File excerpt 1");
  result.page_number = 3;
  expect((await run())[0]?.source).toMatchObject({
    pageStart: 3,
    pageEnd: 3,
    heading: "Page 3 · excerpt 1",
  });
  expect((await run())[0]?.opening).toEqual(result.opening);
  result.is_ocr = true;
  expect((await run())[0]?.source.heading).toBe("OCR · Page 3 · excerpt 1");
  result.page_number = null;
  await expect(run()).rejects.toThrow("Missing OCR page");
  result.is_ocr = false;
  result.page_number = 8000;
  expect((await run())[0]?.source.pageStart).toBe(8000);
  result.page_number = 8001;
  await expect(run()).rejects.toThrow();
  result.page_number = null;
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

it("orders dated claims without inferring years, resolving conflicts or duplicating overlaps", () => {
  const a = entry("1:00 pm", "2 March 2026");
  const b = entry("09:00", "2 March 2026");
  const due = "Invoice 82 due on 30 December 2025";
  const hits = rank(
    [
      document("a", [a, a, entry("08:00"), due].join(" ")),
      document("b", b + " " + entry("12:00", "29 February 2026")),
    ],
    "interview",
  );
  const { timeline, comparisons } = analyseSources(hits);
  expect(timeline.map((t) => t.quote)).toEqual([due, b.slice(4, -1), a.slice(4, -1)]);
  expect(timeline.map((t) => t.sourceId)).toEqual([
    hits[0]!.source.sourceId,
    hits[1]!.source.sourceId,
    hits[0]!.source.sourceId,
  ]);
  expect(comparisons[0]?.conflict).toBe(true);
});

it("reports conflicting times across pages of one file without treating repeats as corroboration", () => {
  const a = rank([document("a", entry("09:00", "12 May 2026"))], "interview")[0]!;
  const b = {
    ...a,
    content: entry("09:45", "12 May 2026"),
    source: { ...a.source, sourceId: "S2", pageStart: 2, pageEnd: 2 },
  };
  expect(compareSources([a, a])).toEqual([]);
  expect(compareSources([a, b])).toMatchObject([
    { withinDocument: true, conflict: true, entries: [{ sourceId: "S1" }, { sourceId: "S2" }] },
  ]);
});
it("separates issue dates from payment deadlines and compares equivalent references", () => {
  const hits = rank(
    [
      document("a", "Invoice F-21 issued on 1 March 2026. Invoice F-21 due on 30 March 2026."),
      document("b", "Invoice #f-21 was issued 3 March 2026."),
    ],
    "invoice",
  );
  expect(compareSources(hits)).toMatchObject([
    { kind: "issue dates", conflict: true, withinDocument: false },
  ]);
});

it("reconciles corroborating times while preserving conflicting accounts and sequence warnings", () => {
  const analysis = analyseSources(
    rank(
      [
        document("a", entry("13:00", "1 May 2026")),
        document("b", entry("1:00 pm", "1 May 2026")),
        document("c", entry("09:00", "1 May 2026") + " Interview ended at 11:00 on 1 May 2026."),
      ],
      "interview",
    ),
  );
  expect(analysis.timeline).toHaveLength(3);
  expect(analysis.timeline[2]?.support).toHaveLength(1);
  expect(analysis.timeline[2]?.disputed).toBe(true);
  expect(analysis.sequenceIssues[0]?.reason).toBe("End time precedes start time");
});
it("checks invoice date order across documents without joining unrelated invoices", () => {
  const check = (ref: string, day: number) =>
    analyseSources(
      rank(
        [
          document("a", "Invoice 77 issued on 4 April 2026."),
          document("b", "Invoice " + ref + " due on " + day + " April 2026."),
        ],
        "invoice",
      ),
    ).sequenceIssues;
  expect(check("77", 3)).toMatchObject([{ reason: "Due date precedes issue date" }]);
  expect(check("78", 3)).toEqual([]);
  expect(check("77", 4)).toEqual([]);
});
