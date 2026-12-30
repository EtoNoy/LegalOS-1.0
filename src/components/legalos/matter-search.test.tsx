import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, it, vi, expect } from "vitest";
import { MatterSearch } from "./matter-search";

const { search, download, load, review } = vi.hoisted(() => ({
  load: vi.fn(),
  review: vi.fn(),
  search: vi.fn(),
  download: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/ai/search.functions", () => ({
  searchMatter: search,
  loadMatterWorkspace: load,
  loadIntelligence: review,
  loadGraph: vi.fn(),
  reviewClaim: vi.fn(),
}));
vi.mock("@/lib/legalos/firm.functions", () => ({ createFirmDocumentVersionDownloadUrl: download }));
const snapshot = {
  rows: [],
  brief: { summary: "Automatic", stamp: "Draft", report: "Briefing text" },
};
beforeEach(() => {
  load.mockResolvedValue(snapshot);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const result = {
  evidenceId: "a".repeat(64),
  searched: 1,
  total: 2,
  more: true,
  matter: { title: "Smith" },
  enabled: true,
  passages: [
    {
      content: "Witness statement",
      source: {
        documentName: "Brief",
        documentVersionId: "v2",
        chunkId: "chunk",
        sourceId: "S1",
        heading: "Page 2",
      },
    },
  ],
};
async function submit() {
  render(<MatterSearch firmId="f" matterId="m" />);
  await screen.findByText("Automatic");
  fireEvent.change(screen.getByLabelText("Question or keywords"), { target: { value: "witness" } });
  fireEvent.click(screen.getByText("Search documents"));
}
it("separates search and generation, displays coverage and downloads the cited revision", async () => {
  search
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ ...result, answer: "Review this", cited: ["S1"] });
  download.mockRejectedValueOnce(Error("private path"));
  await submit();
  await screen.findByText("Witness statement");
  expect(screen.getByRole("status")).toHaveTextContent("1 of 2");
  expect(search.mock.calls[0]?.[0].data).toEqual({
    firmId: "f",
    matterId: "m",
    threadId: expect.any(String),
    turnId: expect.any(String),
    prompt: "witness",
    generate: false,
  });
  fireEvent.click(screen.getByText("Generate answer"));
  await screen.findByText("Review this");
  expect(search.mock.calls[1]?.[0].data.generate).toBe(true);
  expect(search.mock.calls[1]?.[0].data.reviewed).toBe(result.evidenceId);
  fireEvent.click(screen.getByText("Download cited version"));
  expect(download).toHaveBeenCalledWith({ data: { firmId: "f", versionId: "v2" } });
  expect(await screen.findByRole("alert")).not.toHaveTextContent("private path");
  fireEvent.change(screen.getByLabelText("Question or keywords"), {
    target: { value: "different" },
  });
  expect(screen.queryByText("Review this")).toBeNull();
});
it("does not offer generation without retrieved evidence", async () => {
  search.mockResolvedValueOnce({ ...result, passages: [] });
  await submit();
  await screen.findByText(/No matching passages/);
  expect(screen.queryByText("Generate answer")).toBeNull();
});

it("displays processing coverage and conflicting times with both citations", async () => {
  search.mockResolvedValueOnce({
    ...result,
    useIndex: true,
    enabled: false,
    coverage: { ready: 2, total: 4, pending: 1, failed: 1 },
    comparisons: [
      {
        kind: "times",
        label: "interview · 12 May",
        conflict: true,
        entries: [
          { sourceId: "S1", value: "09:00", quote: "interview started at 09:00" },
          { sourceId: "S2", value: "09:45", quote: "interview started at 09:45" },
        ],
      },
    ],
  });
  await submit();
  await screen.findByText(/Different recorded times/);
  expect(screen.getByText(/Hosted index/)).toHaveTextContent("2 of 4 records ready");
  expect(screen.getByRole("link", { name: "S1 · 09:00" })).toHaveAttribute(
    "href",
    "#matter-source-S1",
  );
  expect(screen.getByText(/S2 · 09:45/)).toBeVisible();
  expect(screen.queryByText("Generate answer")).toBeNull();
});

it("links the recorded chronology back to retrieved evidence", async () => {
  search.mockResolvedValueOnce({
    ...result,
    timeline: [
      { sourceId: "S1", quote: "Invoice 14 due on 3 May 2026" },
      { sourceId: "S1", quote: "Hearing started at 12:00 on 5 May 2026" },
    ],
  });
  await submit();
  fireEvent.click(await screen.findByText(/Recorded chronology/));
  const list = screen.getByRole("list");
  expect(list.textContent).toMatch(/Invoice 14.*Hearing started/);
  expect(list.querySelector("a")).toHaveAttribute("href", "#matter-source-S1");
  expect(document.getElementById("matter-source-S1")).toBeTruthy();
});

it("clears reviewed evidence and question when changing matters", async () => {
  search.mockResolvedValueOnce(result);
  const view = render(<MatterSearch firmId="f" matterId="a" />);
  await screen.findByText("Automatic");
  fireEvent.change(screen.getByLabelText("Question or keywords"), { target: { value: "witness" } });
  fireEvent.click(screen.getByText("Search documents"));
  await screen.findByText("Witness statement");
  view.rerender(<MatterSearch firmId="f" matterId="b" />);
  expect(screen.queryByText("Witness statement")).toBeNull();
  expect(screen.getByLabelText("Question or keywords")).toHaveValue("");
});

it("presents OCR limitations and attributed metadata beside the source", async () => {
  search.mockResolvedValueOnce({
    ...result,
    hasOCR: true,
    enabled: false,
    metadata: [
      {
        sourceId: "S1",
        fields: [
          { label: "Possible type", value: "witness statement", quote: "Witness statement" },
        ],
      },
    ],
  });
  await submit();
  await screen.findByText(/OCR errors/);
  fireEvent.click(screen.getByText(/Suggested classification/));
  expect(screen.getByText("Possible type")).toBeVisible();
  expect(screen.queryByText("Generate answer")).toBeNull();
});

it("links date inversions and distinguishes support from disagreement", async () => {
  const entries = [
    { sourceId: "S1", quote: "Invoice 9 issued on 2 May 2026" },
    { sourceId: "S2", quote: "Invoice 9 due on 1 May 2026" },
  ];
  search.mockResolvedValueOnce({
    ...result,
    enabled: false,
    sequenceIssues: [{ label: "Invoice 9", reason: "Due date precedes issue date", entries }],
    timeline: [entries[1], { ...entries[0], support: ["S3"], disputed: true }],
  });
  await submit();
  expect(await screen.findByText(/Due date precedes issue date/)).toBeVisible();
  fireEvent.click(screen.getByText(/Recorded chronology/));
  expect(screen.getByText("Also recorded in S3")).toHaveAttribute("href", "#matter-source-S3");
  expect(screen.getByText("Accounts differ")).toBeVisible();
});

it("keeps a bounded question thread, rechecks evidence and drops unsupported prior answers", async () => {
  search
    .mockResolvedValueOnce({ ...result, providerName: "openai", model: "approved" })
    .mockResolvedValueOnce({ ...result, answer: "The witness arrived at noon.", cited: ["S1"] })
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ ...result, passages: [] });
  await submit();
  await screen.findByText(/OpenAI/);
  fireEvent.click(screen.getByText("Generate answer"));
  await screen.findByText("The witness arrived at noon.");
  fireEvent.click(screen.getByText("Ask a follow-up"));
  const input = screen.getByLabelText("Question or keywords");
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "Where?" } });
  fireEvent.click(screen.getByText("Search documents"));
  await screen.findByText("Witness statement");
  expect(screen.getByText("The witness arrived at noon.")).toBeVisible();
  expect(search.mock.calls[2]?.[0].data).toEqual({
    firmId: "f",
    matterId: "m",
    prompt: "Where?",
    generate: false,
    threadId: search.mock.calls[0]?.[0].data.threadId,
    turnId: expect.any(String),
  });
  fireEvent.change(input, { target: { value: "How?" } });
  fireEvent.click(screen.getByText("Search documents"));
  await screen.findByText(/No matching passages/);
  expect(screen.queryByText("The witness arrived at noon.")).toBeNull();
  fireEvent.click(screen.getByText("New conversation"));
  expect(screen.queryByText("Where?")).toBeNull();
  expect(input).toHaveValue("");
});

it("cannot repopulate a cleared chat with a late response", async () => {
  let finish!: (data: typeof result) => void;
  search.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await submit();
  fireEvent.click(screen.getByText("Stop and clear"));
  expect(search.mock.calls[0]?.[0].signal.aborted).toBe(true);
  finish(result);
  await Promise.resolve();
  expect(screen.queryByText("Witness statement")).toBeNull();
});

it("revalidates a saved thread before resuming and opens the automatic briefing", async () => {
  const row = {
    id: "a",
    thread: "private",
    at: new Date().toISOString(),
    question: "Previous?",
    answer: "Saved answer",
    sources: [{ version: "v", label: "First source" }],
  };
  load.mockResolvedValue({ ...snapshot, rows: [row] });
  render(<MatterSearch firmId="f" matterId="m" />);
  await screen.findByText("Automatic");
  fireEvent.click(screen.getByText("Briefing report"));
  expect(screen.getByText("Briefing text")).toBeVisible();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "private" } });
  expect(await screen.findByText("Saved answer")).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("New conversation"));
  load.mockResolvedValue(snapshot);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "private" } });
  await screen.findByText(/conversation is no longer available/);
  expect(screen.queryByText("Saved answer")).toBeNull();
});

it("discloses the actual server-side context before generation", async () => {
  search.mockResolvedValueOnce({ ...result, previousQuestions: ["Which interview?"] });
  await submit();
  fireEvent.click(await screen.findByText("Review questions included for context"));
  expect(screen.getByText("Which interview?")).toBeVisible();
  expect(search.mock.calls[0]?.[0].data).not.toHaveProperty("previousQuestions");
});

it("requests an assessment only after review and renders the cited briefing", async () => {
  const preview = {
    ...result,
    report: "Evidence only",
    canAssess: true,
    scopeInfo: { documents: 2, distinct: 2, duplicates: [] as string[][], multiple: true },
  };
  search.mockResolvedValueOnce(preview).mockResolvedValueOnce({
    ...preview,
    assessed: true,
    answer: "Draft finding",
    cited: ["S1", "S2"],
    report: "Draft evidence report",
  });
  await submit();
  fireEvent.click(await screen.findByText("Generate case assessment"));
  expect(await screen.findByText("Draft finding")).toBeVisible();
  expect(search.mock.calls[1]?.[0].data).toMatchObject({
    assessment: true,
    generate: true,
    reviewed: result.evidenceId,
  });
  fireEvent.click(screen.getByText("Review evidence briefing"));
  expect(screen.getByText("Draft evidence report")).toBeVisible();
  expect(screen.getByText("Download evidence briefing")).toBeVisible();
});

it("exports the current evidence draft as plain text even when synthesis is blocked", async () => {
  const report = "Disputed · verify both accounts";
  search.mockResolvedValueOnce({
    ...result,
    enabled: false,
    report,
    scopeInfo: { documents: 2, distinct: 2, duplicates: [], multiple: true },
  });
  await submit();
  const button = await screen.findByText("Download evidence briefing");
  expect(screen.queryByText("Generate case assessment")).toBeNull();
  let file: Blob | undefined;
  const revokeObjectURL = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL(blob: Blob) {
        file = blob;
        return "blob:synthetic";
      }
      static override revokeObjectURL = revokeObjectURL;
    },
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.download).toBe("evidence-briefing.txt");
  });
  try {
    fireEvent.click(button);
    expect(click).toHaveBeenCalledOnce();
    expect(file?.type).toBe("text/plain;charset=utf-8");
    expect(file?.size).toBe(new Blob([report]).size);
    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:synthetic");
  } finally {
    click.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it("shows an identity review with links to each account and no generation action", async () => {
  search.mockResolvedValueOnce({
    ...result,
    enabled: false,
    canAssess: false,
    identityIssues: [
      {
        label: "jones · hearing",
        entries: [
          { sourceId: "S1", quote: "Jones attended" },
          { sourceId: "S2", quote: "Alex Jones was absent" },
        ],
      },
    ],
  });
  await submit();
  expect(await screen.findByText("Check identity · jones · hearing")).toBeVisible();
  for (const id of ["S1", "S2"])
    expect(screen.getByRole("link", { name: id })).toHaveAttribute("href", "#matter-source-" + id);
  expect(screen.queryByText("Generate answer")).toBeNull();
  expect(screen.queryByText("Generate case assessment")).toBeNull();
});

it("reviews the index without generation, filters findings and clears stale results on failure", async () => {
  review
    .mockResolvedValueOnce({
      files: [],
      excerptCount: 210,
      more: true,
      coverage: { pending: 1, failed: 0 },
      sections: [
        {
          section: "People",
          count: 2,
          items: [
            { sourceId: "E1", quote: "Officer: Alex", label: "officer" },
            { sourceId: "E1", quote: "Witness: Casey", label: "witness" },
          ],
        },
        {
          section: "Relationships",
          count: 1,
          items: [
            { sourceId: "E1", quote: "Alice Smith represents Alex Jones.", label: "represents" },
          ],
        },
      ],
      sources: { E1: { label: "Statement · Page 2", version: "v2" } },
    })
    .mockRejectedValueOnce(Error("revoked"));
  render(<MatterSearch firmId="f" matterId="m" />);
  fireEvent.click(await screen.findByText("Review indexed files"));
  fireEvent.click(await screen.findByText("People · 2"));
  fireEvent.click(screen.getByText("Relationships · 1"));
  expect(screen.getByText(/Alice Smith represents Alex Jones/)).toBeVisible();
  expect(screen.getByText(/Partial coverage/)).toBeVisible();
  fireEvent.change(screen.getByLabelText("Filter findings"), { target: { value: "casey" } });
  expect(screen.queryByText(/Officer: Alex/)).toBeNull();
  fireEvent.click(screen.getByText(/E1 · Statement/));
  expect(download).toHaveBeenCalledWith({ data: { firmId: "f", versionId: "v2" } });
  expect(search).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Refresh intelligence"));
  await screen.findByText(/Review unavailable/);
  expect(screen.queryByText(/Witness: Casey/)).toBeNull();
});
it("compares two payment terms and prepares a question without sending the excerpts", async () => {
  review.mockResolvedValueOnce({
    files: [],
    coverage: { pending: 0, failed: 0 },
    excerptCount: 2,
    sections: [],
    clauseCount: 2,
    sources: {
      E1: { version: "v1", label: "First agreement" },
      E2: { version: "v2", label: "Second agreement" },
    },
    clauses: [7, 30].map((n, i) => ({
      sourceId: "E" + (i + 1),
      quote: "The Tenant must pay within " + n + " days.",
      topics: [{ title: "Payment", check: "Check the trigger." }],
    })),
  });
  render(<MatterSearch firmId="f" matterId="m" />);
  fireEvent.click(await screen.findByText("Review indexed files"));
  fireEvent.click(await screen.findByText("Contract review"));
  for (const button of screen.getAllByText("Select to compare")) fireEvent.click(button);
  expect(screen.getByText("Removed · 7")).toBeVisible();
  expect(screen.getByText("New · 30")).toBeVisible();
  fireEvent.click(screen.getByText("Reverse comparison"));
  expect(screen.getByText("Removed · 30")).toBeVisible();
  fireEvent.click(screen.getAllByText("Prepare AI question")[0]!);
  const question = screen.getByLabelText("Question or keywords") as HTMLInputElement;
  expect(question.value).toContain("payment provisions");
  expect(question.value).not.toContain("Tenant");
  expect(search).not.toHaveBeenCalled();
});

it("loads an older history selection by thread and clears it on revoked selection", async () => {
  const row = {
    id: "a",
    thread: "older",
    at: new Date().toISOString(),
    question: "Previous?",
    answer: "Older saved answer",
    sources: [{ version: "v", label: "First source" }],
  };
  load.mockResolvedValueOnce({ ...snapshot, rows: [row] });
  const view = render(<MatterSearch firmId="f" matterId="m" initialThread="older" />);
  expect(await screen.findByText("Older saved answer")).toBeVisible();
  expect(load.mock.calls[0]?.[0].data).toEqual({firmId:"f", matterId:"m", threadId:"older"});
  load.mockResolvedValueOnce(snapshot);
  view.rerender(<MatterSearch firmId="f" matterId="m" initialThread="revoked" />);
  await screen.findByText(/conversation is no longer available/);
  expect(screen.queryByText("Older saved answer")).toBeNull();
});
