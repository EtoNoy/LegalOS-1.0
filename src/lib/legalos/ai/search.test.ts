import { createClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import type { Database } from "@/integrations/supabase/types";
import { extract, rank } from "./extraction";
import { search } from "./search.server";

const firmId = "11111111-1111-4111-8111-111111111111",
  matterId = "22222222-2222-4222-8222-222222222222";
const file = {
  firmId,
  matterId,
  documentId: "d",
  versionId: "v",
  name: "Private",
  filename: "test.docx",
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("extracts Word body paragraphs, ignoring deleted text and other ZIP entries", () => {
  const lines = extract(
    zipSync({
      "word/document.xml": strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:del><w:t>old</w:t></w:del><w:r><w:t>Interview &amp; dates</w:t></w:r></w:p></w:body></w:document>',
      ),
      other: strToU8("private"),
    }),
    file.filename,
  );
  expect(lines).toEqual(["Interview & dates"]);
  expect(rank([{ file, lines }], "When was the interview?")[0]?.source.heading).toBe("Paragraph 1");
});
it("rejects invalid text and compressed expansion beyond the story limit", () => {
  expect(() => extract(new Uint8Array([255]), "a.txt")).toThrow();
  expect(() =>
    extract(zipSync({ "word/document.xml": new Uint8Array(2200000) }), "a.docx"),
  ).toThrow();
});
it("ranks matching terms and preserves locators on long lines", () => {
  const lines = ["hearing " + "x".repeat(1300) + " hearing adjourned"];
  expect(rank([{ file, lines }], "hearing adjourned", 1)[0]?.source.heading).toContain("800");
});
function fixture(deny = "", content = "abc", citation = "S1") {
  const actor = crypto.randomUUID();
  vi.stubEnv("LEGALOS_LOCAL_AI_TOKEN", undefined);
  vi.stubEnv("LEGALOS_AI_PROVIDER", "lovable");
  vi.stubEnv("LEGALOS_HOSTED_INDEX", undefined);
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", firmId);
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "test");
  vi.stubEnv("LOVABLE_API_KEY", "synthetic");
  const phases: string[] = [];
  let version = "v";
  const request = vi.fn<typeof fetch>(async (url, options) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/consume_matter_ai_generation_slot")) {
      expect(JSON.parse(String(options?.body))).toEqual({ _firm: firmId, _matter: matterId });
      if (deny === "error") return Response.json({ message: "internal" }, { status: 403 });
      return Response.json(deny !== "limit");
    }
    if (path.endsWith("/matters")) return Response.json({ id: matterId });
    if (path.endsWith("/documents"))
      return Response.json([{ id: "d", name: "Private", current_version_id: version }]);
    if (path.endsWith("/document_versions"))
      return Response.json([
        {
          id: version,
          version_number: 1,
          document_id: "d",
          original_filename: "a.txt",
          storage_path: firmId + "/d/a.txt",
          file_size: 3,
          content_sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        },
      ]);
    if (path.endsWith("/record_matter_ai_access")) {
      const phase = JSON.parse(String(options?.body))._phase;
      phases.push(phase);
      return phase === deny && (phase !== "return" || phases.includes("gateway"))
        ? Response.json({ message: "Denied" }, { status: 403 })
        : Response.json("receipt");
    }
    if (path.endsWith("/a.txt")) return new Response(content);
    throw Error("Unexpected request");
  });
  const client = createClient<Database>("https://test.invalid", "test", {
    global: { fetch: request, headers: { Authorization: "Bearer test" } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const provider = vi.fn(async () =>
    Response.json({
      choices: [
        { message: { content: JSON.stringify({ text: "Supported", citedSourceIds: [citation] }) } },
      ],
    }),
  );
  vi.stubGlobal("fetch", provider);
  const query = (
    prompt: string,
    generate: boolean,
    reviewed?: string,
    previousQuestions?: string[],
    assessment = false,
  ) =>
    search(
      client,
      actor,
      { firmId, matterId, prompt, generate, reviewed, previousQuestions, assessment },
      new AbortController().signal,
    );
  return {
    query,
    replaceVersion: () => {
      version = "new-version";
    },
    phases,
    request,
    provider,
    run: async (prompt = "abc", generate = true) => {
      const preview = await query(prompt, false);
      return generate ? query(prompt, true, preview.evidenceId) : preview;
    },
  };
}
it("checks all phases and withholds filenames from the model", async () => {
  const f = fixture();
  expect(await f.run()).toMatchObject({ cited: ["S1"], answer: "Supported" });
  expect(f.phases).toEqual(["read", "return", "read", "gateway", "return"]);
  expect(JSON.stringify(f.provider.mock.calls)).not.toContain("Private");
});
it.each(["read", "gateway", "return"])("fails closed on %s revocation", async (phase) => {
  const f = fixture(phase);
  await expect(f.run()).rejects.toThrow();
  expect(f.provider).toHaveBeenCalledTimes(phase === "return" ? 1 : 0);
});
it("withholds mismatched bytes", async () => {
  const f = fixture("", "bad");
  await expect(f.run()).rejects.toThrow("Integrity");
  expect(f.provider).not.toHaveBeenCalled();
});
it("never generates for an empty match or search-only request", async () => {
  const f = fixture();
  expect((await f.run("absent")).passages).toEqual([]);
  expect((await f.run("abc", false)).passages).toHaveLength(1);
  expect(f.provider).not.toHaveBeenCalled();
});
it("rejects forged citations", async () => {
  await expect(fixture("", "abc", "S9").run()).rejects.toThrow("unknown source");
});
it("disables retrieval outside the configured test firm", async () => {
  const f = fixture();
  vi.stubEnv("LEGALOS_AI_TEST_FIRM", "other");
  await expect(f.run()).rejects.toThrow();
  expect(f.request).not.toHaveBeenCalled();
});

it("keeps exact page provenance for a digital PDF", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const { pdfPages } = await import("./pdf.server");
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Cover");
  doc.addPage().drawText("Hearing adjourned");
  const lines = await pdfPages(await doc.save(), new AbortController().signal);
  const results = rank([{ file: { ...file, filename: "brief.pdf" }, lines }], "hearing");
  expect(results[0]?.source).toMatchObject({ pageStart: 2, pageEnd: 2, heading: "Page 2" });
  expect(results[0]?.content).not.toContain("Cover");
});

it("keeps retrieval lexical below the semantic cutoff and rejects unrelated model spans", async () => {
  const { localAI } = await import("./local.server");
  const worker = localAI("x".repeat(32), new AbortController().signal);
  const mock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ scores: [0.1], hits: 0 }))
    .mockResolvedValueOnce(Response.json({ scores: [0.73], hits: 1 }))
    .mockResolvedValueOnce(Response.json({ index: 0, span: "fabricated" }));
  vi.stubGlobal("fetch", mock);
  const files = [{ file, lines: ["A stolen automobile"] }];
  expect((await worker.rank("scope", files, "satellite")).passages).toHaveLength(0);
  const { passages, hits } = await worker.rank("scope", files, "car theft");
  expect(hits).toBe(1);
  expect(passages[0]?.content).toBe("A stolen automobile");
  await expect(
    worker
      .provider("car theft", passages)
      .generate({ task: "matter_question", systemInstruction: "", prompt: "" }),
  ).rejects.toThrow("Unsupported answer");
});
it("rejects a missing semantic score and disallows short worker tokens", async () => {
  const { localAI } = await import("./local.server");
  expect(() => localAI("bad", new AbortController().signal)).toThrow();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ scores: [], hits: 0 })));
  await expect(
    localAI("x".repeat(32), new AbortController().signal).rank(
      "scope",
      [{ file, lines: ["Evidence"] }],
      "query",
    ),
  ).rejects.toThrow();
});

it("prevents model calls for missing, superseded or unrelated evidence", async () => {
  const f = fixture();
  const preview = await f.query("abc", false);
  await expect(f.query("abc", true)).rejects.toThrow("Evidence changed");
  await expect(f.query("abc", true, "f".repeat(64))).rejects.toThrow("Evidence changed");
  await expect(f.query("abc?", true, preview.evidenceId)).rejects.toThrow("Evidence changed");
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "different");
  await expect(f.query("abc", true, preview.evidenceId)).rejects.toThrow("Evidence changed");
  expect(f.provider).not.toHaveBeenCalled();
  expect(f.phases).not.toContain("gateway");
});

it("requires fresh review when identical text is uploaded as a new version", async () => {
  const f = fixture();
  const first = await f.query("abc", false);
  f.replaceVersion();
  await expect(f.query("abc", true, first.evidenceId)).rejects.toThrow("Evidence changed");
  expect(f.provider).not.toHaveBeenCalled();
  const latest = await f.query("abc", false);
  expect(latest.evidenceId).not.toBe(first.evidenceId);
  expect((await f.query("abc", true, latest.evidenceId)).answer).toBe("Supported");
});

it("preserves OCR provenance separately from the displayed page heading", () => {
  const hits = rank(
    [
      {
        file: { ...file, filename: "mixed.pdf", ocrPages: [2] },
        lines: ["Witness one", "Witness two"],
      },
    ],
    "witness",
  );
  expect(hits.map((p) => [p.source.pageStart, p.source.ocr])).toEqual([
    [1, false],
    [2, true],
  ]);
});

it("blocks generation on unverified OCR even when the supplied review digest matches", async () => {
  const f = fixture();
  vi.stubEnv("LEGALOS_HOSTED_INDEX", "1");
  const hosted = await import("./indexed.server");
  const coverage = vi
    .spyOn(hosted, "coverageForMatter")
    .mockResolvedValue({ total: 1, ready: 1, pending: 0, failed: 0 });
  const matches = vi
    .spyOn(hosted, "indexedSearch")
    .mockResolvedValue(
      rank(
        [{ file: { ...file, filename: "a.pdf", ocrPages: [1] }, lines: ["Witness statement"] }],
        "witness",
      ),
    );
  try {
    const preview = await f.query("witness", false);
    expect(preview).toMatchObject({ enabled: false, hasOCR: true });
    await expect(f.query("witness", true, preview.evidenceId)).rejects.toThrow(
      "Review the sources first",
    );
    expect(f.phases).not.toContain("gateway");
    expect(f.provider).not.toHaveBeenCalled();
  } finally {
    coverage.mockRestore();
    matches.mockRestore();
  }
});

it("retrieves again for a follow-up and binds the provider and context to review", async () => {
  const f = fixture();
  const previous = ["Find abc"];
  const preview = await f.query("When?", false, undefined, previous);
  expect(preview.passages).toHaveLength(1);
  await expect(f.query("When?", true, preview.evidenceId, ["Other abc"])).rejects.toThrow(
    "Evidence changed",
  );
  vi.stubEnv("LEGALOS_AI_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  await expect(f.query("When?", true, preview.evidenceId, previous)).rejects.toThrow(
    "Evidence changed",
  );
  expect(f.provider).not.toHaveBeenCalled();
  vi.stubEnv("LEGALOS_AI_PROVIDER", "lovable");
  const answer = await f.query("When?", true, preview.evidenceId, previous);
  expect(answer.cited).toEqual(["S1"]);
  expect(JSON.stringify(f.provider.mock.calls)).toContain("Find abc");
  expect(f.phases.at(-1)).toBe("return");
});

it("rejects a cited echo instead of presenting the question as an answer", async () => {
  const f = fixture();
  f.provider.mockResolvedValueOnce(
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({ text: "abc", citedSourceIds: ["S1"] }),
          },
        },
      ],
    }),
  );
  await expect(f.run()).rejects.toThrow("echoed");
});

it("requires reviewed and distinct citations and blocks disputed assessments before the gateway", async () => {
  const f = fixture();
  vi.stubEnv("LEGALOS_HOSTED_INDEX", "1");
  const hosted = await import("./indexed.server");
  const hits = rank(
    [
      "Casey attended the interview on 12 May 2026.",
      "Casey was present at the interview on 12 May 2026.",
    ].map((text, i) => ({
      file: { ...file, documentId: "d" + i, versionId: "v" + i },
      lines: [text],
    })),
    "interview",
  );
  const coverage = vi
    .spyOn(hosted, "coverageForMatter")
    .mockResolvedValue({ total: 2, ready: 2, pending: 0, failed: 0 });
  const index = vi.spyOn(hosted, "indexedSearch").mockResolvedValue(hits);
  try {
    const preview = await f.query("interview", false);
    expect(preview.canAssess).toBe(true);
    const assess = (id: string) => f.query("interview", true, id, undefined, true);
    await expect(assess(preview.evidenceId)).rejects.toThrow("Insufficient cited");
    f.provider.mockResolvedValueOnce(
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: "Both records report attendance. Verify the recording.",
                citedSourceIds: ["S1", "S2"],
              }),
            },
          },
        ],
      }),
    );
    const result = await assess(preview.evidenceId);
    expect(result.report).toContain("Both records report attendance");
    expect(result.report).toContain("Matching accounts");
    expect(result.answer).toContain("Provisional case assessment");
    hits[1]!.content = "Casey did not attend the interview on 12 May 2026.";
    await expect(assess(preview.evidenceId)).rejects.toThrow("Evidence changed");
    const conflict = await f.query("interview", false);
    expect(conflict.report).toContain("Potential discrepancy");
    expect(conflict.enabled).toBe(false);
    await expect(assess(conflict.evidenceId)).rejects.toThrow("Review the sources");
    hits[1]!.content = "Casey Jones attended the interview on 12 May 2026.";
    const ambiguous = await f.query("interview", false);
    expect(ambiguous.identityIssues).toHaveLength(1);
    expect(ambiguous.report).toContain("Check identity");
    expect(ambiguous.canAssess).toBe(false);
    await expect(assess(ambiguous.evidenceId)).rejects.toThrow("Review the sources");
    hits[0]!.content = "Invoice 77 total AUD $200.";
    hits[1]!.content = "Correction: Invoice 77 total AUD $250.";
    const corrected = await f.query("interview", false);
    expect(corrected.report).toContain("Correction: Invoice 77 total AUD $250");
    expect(corrected.enabled).toBe(false);
    await expect(assess(corrected.evidenceId)).rejects.toThrow("Review the sources");
    expect(f.provider).toHaveBeenCalledTimes(2);
  } finally {
    index.mockRestore();
    coverage.mockRestore();
  }
});

it("requires all requested pages in a reviewed answer and refuses missing pages", async () => {
  const f = fixture();
  vi.stubEnv("LEGALOS_HOSTED_INDEX", "1");
  const hosted = await import("./indexed.server");
  const coverage = vi
    .spyOn(hosted, "coverageForMatter")
    .mockResolvedValue({ total: 1, ready: 1, pending: 0, failed: 0 });
  const hit = rank([{ file, lines: ["Witness evidence"] }], "witness")[0]!;
  const matches = vi
    .spyOn(hosted, "indexedSearch")
    .mockImplementation(async (_client, _firm, _matter, term) => {
      const page = Number(term.slice(5));
      if (page === 4000) return [];
      return [
        {
          ...hit,
          content: "Evidence on physical page " + page,
          source: { ...hit.source, pageStart: page, pageEnd: page, chunkId: "generation/" + page },
        },
      ];
    });
  try {
    const question = "Compare pages 1 and 8,000";
    const preview = await f.query(question, false);
    expect(preview.searchPlan?.pages).toEqual([1, 8000]);
    expect(preview.enabled).toBe(true);
    await expect(f.query(question, true, preview.evidenceId)).rejects.toThrow(
      "Insufficient cited pages",
    );
    f.provider.mockResolvedValueOnce(
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: "Both pages record evidence.",
                citedSourceIds: ["S1", "S2"],
              }),
            },
          },
        ],
      }),
    );
    expect((await f.query(question, true, preview.evidenceId)).cited).toEqual(["S1", "S2"]);
    const follow = await f.query("How do those pages differ?", false, undefined, [question]);
    expect(follow.searchPlan?.pages).toEqual([1, 8000]);
    const next = await f.query("Check the next two pages", false, undefined, ["Read page 3997"]);
    expect(next.searchPlan?.pages).toEqual([3998, 3999]);
    const unclear = await f.query("Review that page", false, undefined, [question]);
    expect(unclear.searchPlan).toMatchObject({ unresolved: true, passes: 0 });
    expect(unclear.enabled).toBe(false);
    expect(unclear.passages).toEqual([]);
    const gap = await f.query("Compare pages 1, 4000 and 8000", false);
    expect(gap.searchPlan?.missing).toEqual([4000]);
    expect(gap.enabled).toBe(false);
  } finally {
    matches.mockRestore();
    coverage.mockRestore();
  }
});

it.each(["limit", "error"])("withholds conversations on distributed limiter %s", async (reason) => {
  const f = fixture(reason);
  await expect(f.run()).rejects.toThrow();
  expect(f.provider).not.toHaveBeenCalled();
  expect(
    f.request.mock.calls.filter(([url]) =>
      String(url).includes("consume_matter_ai_generation_slot"),
    ),
  ).toHaveLength(1);
});
