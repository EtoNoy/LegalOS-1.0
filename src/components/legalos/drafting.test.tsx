// jsdom has no text layout. The Chromium drafting suite checks real ranges and scrolling.
if (!Range.prototype.getClientRects)
  Object.defineProperties(Range.prototype, {
    getClientRects: { value: () => [] },
    getBoundingClientRect: { value: () => document.body.getBoundingClientRect() },
  });
vi.mock("@/lib/legalos/ai/search.functions", () => ({ loadGraph: vi.fn() }));
import { afterEach, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { WritingDesk } from "./drafting";
const { save, load, propose } = vi.hoisted(() => ({
  save: vi.fn(),
  load: vi.fn(),
  propose: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ useBlocker: vi.fn(), Link: "a" }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/firm.functions", () => ({ getFirmMatterDirectory: vi.fn() }));
vi.mock("@/lib/legalos/drafts.functions", () => ({
  saveWorkingDraft: save,
  readWorkingDraft: load,
  proposeDraft: propose,
}));
const scope = { firmId: crypto.randomUUID(), matterId: crypto.randomUUID() };
const initial = {
  id: crypto.randomUUID(),
  title: "Advice",
  revision: 2,
  body: {
    type: "doc" as const,
    content: [
      { type: "paragraph" as const, content: [{ type: "text" as const, text: "Original letter" }] },
    ],
  },
};
async function desk() {
  render(<WritingDesk scope={scope} initial={initial} destination="test" close={() => {}} />);
  await screen.findByText("Original letter");
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("previews generation as text and only changes the editor on acceptance", async () => {
  await desk();
  propose.mockResolvedValue("<img src=x>\nA letter");
  fireEvent.change(screen.getByLabelText("Drafting instructions"), {
    target: { value: "Generate a letter" },
  });
  fireEvent.click(screen.getByText("Generate draft"));
  await screen.findByText("Replace entire draft");
  expect(screen.getByLabelText("Draft content")).toHaveTextContent("Original letter");
  expect(propose.mock.calls[0]![0].data.selection).toBe("");
  fireEvent.click(screen.getByText("Replace entire draft"));
  expect(screen.getByLabelText("Draft content")).toHaveTextContent("<img src=x>");
  expect(document.querySelector("img")).toBeNull();
});
it("only sends the bounded selection and applies a contextual replacement", async () => {
  await desk();
  const el = screen.getByLabelText("Draft content") as HTMLElement & {
    editor: import("@tiptap/core").Editor;
  };
  el.editor.commands.setTextSelection({ from: 1, to: 9 });
  propose.mockResolvedValue("Updated");
  fireEvent.change(screen.getByLabelText("Drafting instructions"), {
    target: { value: "Simplify" },
  });
  fireEvent.click(screen.getByText("Rewrite selection"));
  fireEvent.click(await screen.findByText("Replace selection"));
  expect(propose.mock.calls[0]![0].data).toMatchObject({
    selection: "Original",
    before: "",
    after: " letter",
  });
  expect(el).toHaveTextContent("Updated letter");
});
it("retains edits and offers a separate copy after a conflict", async () => {
  await desk();
  save.mockResolvedValueOnce({ conflict: true }).mockResolvedValueOnce({ revision: 1 });
  fireEvent.change(screen.getByLabelText("Draft title"), { target: { value: "Changed" } });
  fireEvent.click(screen.getByText("Save"));
  fireEvent.click(await screen.findByText("Save as copy"));
  await screen.findByText("Saved · v1");
  expect(save.mock.calls[0]![0].data.expected).toBe(2);
  expect(save.mock.calls[1]![0].data.draft).not.toBe(initial.id);
});
it("autosaves rich text against the revision that was opened", async () => {
  await desk();
  save.mockResolvedValueOnce({ revision: 3 });
  fireEvent.change(screen.getByLabelText("Draft title"), { target: { value: "New title" } });
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 5000 });
  expect(save.mock.calls[0]![0].data).toMatchObject({
    ...scope,
    title: "New title",
    expected: 2,
    body: initial.body,
  });
});
it("rejects an outdated proposal after intervening edits", async () => {
  await desk();
  propose.mockResolvedValue("Outdated");
  fireEvent.change(screen.getByLabelText("Drafting instructions"), {
    target: { value: "Generate" },
  });
  fireEvent.click(screen.getByText("Generate draft"));
  const apply = await screen.findByText("Replace entire draft");
  const el = screen.getByLabelText("Draft content") as HTMLElement & {
    editor: import("@tiptap/core").Editor;
  };
  el.editor.commands.insertContent("Recent ");
  fireEvent.click(apply);
  expect(screen.getByRole("alert")).toHaveTextContent("draft changed");
  expect(el).toHaveTextContent("Recent");
});

it("persists real formatting and lists, then updates outline and word count", async () => {
  await desk();
  const el = screen.getByLabelText("Draft content") as HTMLElement & {
    editor: import("@tiptap/core").Editor;
  };
  el.editor.commands.selectAll();
  fireEvent.change(screen.getByLabelText("Font family"), { target: { value: "Georgia" } });
  fireEvent.change(screen.getByLabelText("Font size"), { target: { value: "14pt" } });
  fireEvent.click(screen.getByLabelText("Align center"));
  fireEvent.click(screen.getByLabelText("Numbered list"));
  expect(el.querySelector("ol")).toBeTruthy();
  save.mockResolvedValueOnce({ revision: 3 });
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText("Saved · v3");
  const body = JSON.stringify(save.mock.calls[0]![0].data.body);
  for (const part of ["orderedList", "center", "Georgia", "14pt"]) expect(body).toContain(part);
  fireEvent.click(screen.getByLabelText("Numbered list"));
  fireEvent.change(screen.getByLabelText("Paragraph style"), { target: { value: "1" } });
  fireEvent.click(screen.getByText("Outline"));
  expect(await screen.findByRole("button", { name: "Original letter" })).toBeVisible();
  expect(screen.getByText("2 words")).toBeVisible();
});

it("saves with the platform shortcut and toggles the side panel", async () => {
  await desk();
  fireEvent.click(screen.getByLabelText("Toggle side panel"));
  expect(screen.getByText("Assistant")).not.toBeVisible();
  save.mockResolvedValueOnce({ revision: 3 });
  fireEvent.change(screen.getByLabelText("Draft title"), { target: { value: "Revised" } });
  fireEvent.keyDown(window, { key: "s", metaKey: true });
  await screen.findByText("Saved · v3");
  expect(save).toHaveBeenCalledTimes(1);
});

it("rejects an AI proposal when its approved source disappears before acceptance", async () => {
  const { loadGraph } = await import("@/lib/legalos/ai/search.functions");
  const id = crypto.randomUUID(),
    version = crypto.randomUUID();
  vi.mocked(loadGraph)
    .mockResolvedValueOnce({
      canReview: true,
      edges: [
        {
          id,
          version_id: version,
          version_number: 1,
          ordinal: 1,
          page: 2,
          name: "Statement",
          live: true,
          retired: null,
          captured: "now",
          claim: { subject: null, predicate: "Witness", object: "Kelly", quote: "Witness: Kelly" },
          decisions: [
            {
              verdict: "approved",
              correction: null,
              reviewer: crypto.randomUUID(),
              revision: 1,
              decided: "now",
            },
          ],
        },
      ],
    })
    .mockResolvedValueOnce({ canReview: true, edges: [] });
  await desk();
  fireEvent.click(screen.getByText("Sources"));
  fireEvent.click(screen.getByText("Load sources"));
  fireEvent.click(await screen.findByLabelText("Use in assistant"));
  fireEvent.click(screen.getByText("Assistant"));
  propose.mockResolvedValue("The witness is Kelly.");
  fireEvent.change(screen.getByLabelText("Drafting instructions"), {
    target: { value: "Identify the witness" },
  });
  fireEvent.click(screen.getByText("Generate draft"));
  fireEvent.click(await screen.findByText("Replace entire draft"));
  expect(propose.mock.calls[0]![0].data.evidence).toEqual([
    { id, version, revision: 1, offset: 0 },
  ]);
  expect(await screen.findByRole("alert")).toHaveTextContent("Evidence changed");
  expect(screen.getByLabelText("Draft content")).toHaveTextContent("Original letter");
});
it("applies spacing and finds and replaces exact text", async () => {
  await desk();
  fireEvent.click(screen.getByText("Layout"));
  fireEvent.click(screen.getByText("1.5"));
  const el = screen.getByLabelText("Draft content");
  expect(el.querySelector("p")?.style.lineHeight).toBe("1.5");
  fireEvent.click(screen.getByText("Review"));
  fireEvent.change(screen.getByLabelText("Find text"), { target: { value: "Original" } });
  fireEvent.change(screen.getByLabelText("Replace with"), { target: { value: "Updated" } });
  fireEvent.click(screen.getByText("Find next"));
  fireEvent.click(screen.getByText("Replace"));
  expect(el).toHaveTextContent("Updated letter");
});

it("saves layout-only edits in the current draft revision", async () => {
  await desk();
  save.mockResolvedValueOnce({ revision: 3 });
  fireEvent.click(screen.getByText("Layout"));
  fireEvent.change(screen.getByLabelText("Header"), { target: { value: "Private" } });
  fireEvent.change(screen.getByLabelText("Margins"), { target: { value: "72" } });
  fireEvent.click(screen.getByLabelText("Page numbers"));
  fireEvent.keyDown(window, { key: "s", metaKey: true });
  await screen.findByText("Saved · v3");
  expect(save.mock.calls[0]![0].data.body.attrs.layout).toEqual({
    header: "Private",
    footer: "",
    numbers: true,
    margin: 72,
  });
});

vi.mock("./firm-context", () => ({
  useFirm: () => ({ firm: { id: scope.firmId }, role: "solicitor", userId: "tester" }),
}));
it("previews an outline before choosing a matter and resets to browsing", async () => {
  const { Drafting } = await import("./drafting");
  render(<Drafting matter={undefined} start={undefined} />);
  fireEvent.click(screen.getByLabelText("Preview Letter of advice"));
  expect(screen.getByText("Our advice")).toBeVisible();
  fireEvent.click(screen.getByText("Use template"));
  expect(screen.getByLabelText("Find a matter")).toHaveFocus();
  expect(screen.getByText("Choose a matter for Letter of advice")).toBeVisible();
  fireEvent.click(screen.getByText("Find drafts"));
  expect(screen.getByText("Find drafts by matter")).toBeVisible();
  expect(save).not.toHaveBeenCalled();
});
it("sorts and filters the open matter's drafts without fetching document bodies", async () => {
  const { Drafting } = await import("./drafting");
  load.mockResolvedValueOnce({
    matter: "Example",
    heads: ["Witness note", "Advice"].map((title) => ({
      title,
      draft: title,
      revision: 1,
      saved: "2026-10-01",
    })),
  });
  render(<Drafting matter={scope.matterId} start={undefined} />);
  await screen.findByText("Witness note");
  fireEvent.change(screen.getByLabelText("Sort drafts"), { target: { value: "title" } });
  expect(document.querySelector(".draft-row strong")).toHaveTextContent("Advice");
  fireEvent.change(screen.getByLabelText("Search drafts"), { target: { value: "NOTE" } });
  expect(document.querySelector(".draft-row strong")).toHaveTextContent("Witness note");
  expect(document.querySelectorAll(".draft-row")).toHaveLength(1);
  expect(load).toHaveBeenCalledTimes(1);
});
it("requires review preview and sends just the chosen text without editing", async () => {
  await desk();
  const el = screen.getByLabelText("Draft content") as HTMLElement & {
    editor: import("@tiptap/core").Editor;
  };
  el.editor.commands.setTextSelection({ from: 1, to: 9 });
  fireEvent.click(screen.getByText("Review draft or selection"));
  expect(propose).not.toHaveBeenCalled();
  propose.mockResolvedValueOnce(
    JSON.stringify({
      findings: [
        {
          kind: "Ambiguity",
          quote: "Original",
          concern: "Check the meaning.",
          check: "Confirm with client.",
        },
      ],
    }),
  );
  fireEvent.click(screen.getByText("Run AI review"));
  expect(await screen.findByText("Check the meaning.")).toBeVisible();
  fireEvent.click(screen.getByText("Show in draft"));
  expect(el.editor.state.selection.from).toBe(1);
  expect(el.editor.state.selection.to).toBe(9);
  expect(propose.mock.calls[0]![0].data).toMatchObject({
    review: true,
    selection: "Original",
    before: "",
    after: "",
    evidence: [],
  });
  expect(screen.queryByText("Replace selection")).toBeNull();
  expect(el).toHaveTextContent("Original letter");
  expect(save).not.toHaveBeenCalled();
});
it("appends proposed paragraphs without replacing earlier text", async () => {
  await desk();
  propose.mockResolvedValueOnce("New paragraph");
  fireEvent.click(screen.getByText("Client update"));
  fireEvent.click(screen.getByText("Generate draft"));
  fireEvent.click(await screen.findByText("Append to draft"));
  const el = screen.getByLabelText("Draft content");
  expect(el.querySelectorAll("p")).toHaveLength(2);
  expect(el).toHaveTextContent("Original letterNew paragraph");
});
it("selects a placeholder across formatting boundaries", async () => {
  await desk();
  const el = screen.getByLabelText("Draft content") as HTMLElement & {
    editor: import("@tiptap/core").Editor;
  };
  el.editor.commands.setContent("<p>Dear [<strong>client</strong>],</p>");
  fireEvent.click(screen.getByText("Checks"));
  fireEvent.click(await screen.findByText("[client]"));
  const { doc, selection } = el.editor.state;
  expect(doc.textBetween(selection.from, selection.to)).toBe("[client]");
});
it("saves evidence links independently of proposal selections and prompts a recheck", async () => {
  const { loadGraph } = await import("@/lib/legalos/ai/search.functions");
  const id = crypto.randomUUID(),
    version = crypto.randomUUID();
  vi.mocked(loadGraph)
    .mockResolvedValueOnce({
      canReview: true,
      edges: [
        {
          id,
          version_id: version,
          version_number: 1,
          ordinal: 1,
          page: 1,
          name: "Private exhibit",
          live: true,
          retired: null,
          captured: "now",
          claim: { subject: null, predicate: "Witness", object: "Kelly", quote: "Witness Kelly" },
          decisions: [
            {
              verdict: "approved",
              revision: 1,
              reviewer: crypto.randomUUID(),
              decided: "now",
              correction: null,
            },
          ],
        },
      ],
    })
    .mockResolvedValueOnce({ canReview: true, edges: [] });
  await desk();
  fireEvent.click(screen.getByText("Sources"));
  fireEvent.click(screen.getByText("Load sources"));
  fireEvent.click(await screen.findByText("Link to draft"));
  expect(screen.getByLabelText("Use in assistant")).not.toBeChecked();
  save.mockResolvedValueOnce({ revision: 3 });
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText("Saved · v3");
  const body = save.mock.calls[0]![0].data.body;
  expect(body.attrs.sources).toEqual([{ id, version, revision: 1, offset: 0 }]);
  expect(JSON.stringify(body)).not.toContain("Kelly");
  fireEvent.click(screen.getByText("Checks"));
  expect(await screen.findByText(/Needs review/)).toBeVisible();
});
it("compares figures and restores the historical links and layout with the text", async () => {
  await desk();
  const sources = [
    { id: crypto.randomUUID(), version: crypto.randomUUID(), offset: 0, revision: 2 },
  ];
  const layout = { header: "Earlier", footer: "", margin: 72, numbers: true };
  load.mockResolvedValueOnce({
    record: {
      title: "Earlier",
      revision: 1,
      body: {
        type: "doc",
        attrs: { sources, layout },
        content: [{ type: "paragraph", content: [{ type: "text", text: "Payment $1,200" }] }],
      },
    },
  });
  fireEvent.click(screen.getByText("History"));
  expect(await screen.findByText("Removed · $1,200")).toBeVisible();
  expect(screen.getByLabelText("Draft content")).toHaveTextContent("Original letter");
  fireEvent.click(screen.getByText("Restore as new version"));
  expect(screen.getByLabelText("Draft content")).toHaveTextContent("Payment $1,200");
  save.mockResolvedValueOnce({ revision: 3 });
  fireEvent.click(screen.getByText("Save"));
  await screen.findByText("Saved · v3");
  expect(save.mock.calls[0]![0].data.body.attrs).toEqual({ sources, layout });
});
it("keeps the same editable document through layout and focus changes", async () => {
  await desk();
  const original = document.querySelector(".continuous .tiptap");
  expect(original).toBeTruthy();
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("A4");
  click("Fit page");
  click("Continuous");
  click("Focus mode");
  expect(document.querySelector(".draft-frame[data-focus=true]")).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(document.querySelector(".draft-frame[data-focus=false]")).toBeTruthy();
  expect(document.querySelector(".continuous .tiptap")).toBe(original);
});

it("finds across marks and replaces the confirmed matches in a single undo step", async () => {
  const content = [
    {
      type: "paragraph" as const,
      content: [
        { type: "text" as const, text: "Law", marks: [{ type: "bold" as const }] },
        { type: "text" as const, text: " firm, law firm, law firms." },
      ],
    },
  ];
  render(
    <WritingDesk
      scope={scope}
      initial={{ ...initial, body: { type: "doc", content } }}
      destination="test"
      close={() => {}}
    />,
  );
  const el = await screen.findByLabelText("Draft content");
  fireEvent.click(screen.getByText("Review"));
  fireEvent.change(screen.getByLabelText("Find text"), { target: { value: "law firm" } });
  fireEvent.click(screen.getByLabelText("Whole words"));
  expect(await screen.findByText("2 matches")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Match case"));
  expect(el.querySelectorAll(".draft-hit")).toHaveLength(1);
  fireEvent.click(screen.getByLabelText("Match case"));
  fireEvent.change(screen.getByLabelText("Replace with"), { target: { value: "practice" } });
  fireEvent.click(screen.getByText("Replace all"));
  expect(el).toHaveTextContent("Law firm, law firm, law firms.");
  fireEvent.click(screen.getByText("Replace 2 matches?"));
  expect(el).toHaveTextContent("practice, practice, law firms.");
  expect(el.querySelector("strong")).toHaveTextContent("practice");
  fireEvent.click(screen.getByText("Home"));
  fireEvent.click(screen.getByLabelText("Undo"));
  expect(el).toHaveTextContent("Law firm, law firm, law firms.");
});
it("persists paper orientation, character spacing and paragraph rules", async () => {
  await desk();
  save.mockResolvedValueOnce({ revision: 3 });
  fireEvent.click(screen.getByText("Review"));
  fireEvent.change(screen.getByLabelText("Find text"), { target: { value: "Original" } });
  fireEvent.click(screen.getByText("Find next"));
  fireEvent.click(screen.getByText("Home"));
  fireEvent.change(screen.getByLabelText("Change case"), { target: { value: "upper" } });
  fireEvent.change(screen.getByLabelText("Character spacing"), { target: { value: "10" } });
  fireEvent.click(screen.getByText("Layout"));
  fireEvent.change(screen.getByLabelText("Paper size"), { target: { value: "Legal" } });
  fireEvent.change(screen.getByLabelText("Orientation"), { target: { value: "Landscape" } });
  fireEvent.change(screen.getByLabelText("Space before"), { target: { value: "12" } });
  fireEvent.click(screen.getByText("Keep with next"));
  fireEvent.keyDown(window, { key: "s", ctrlKey: true });
  await screen.findByText("Saved · v3");
  const body = save.mock.calls[0]![0].data.body;
  expect(body.attrs.layout.paper).toEqual({ w: 20160, h: 12240 });
  expect(body.content[0].attrs).toMatchObject({ before: 12, keepNext: true });
  expect(body.content[0].content[0]).toMatchObject({
    text: "ORIGINAL",
    marks: [{ type: "textStyle", attrs: { tracking: 10 } }],
  });
});
it("inserts the selected table size", async () => {
  await desk();
  fireEvent.click(screen.getByText("Insert"));
  fireEvent.change(screen.getByLabelText("Table rows"), { target: { value: "4" } });
  fireEvent.change(screen.getByLabelText("Table columns"), { target: { value: "2" } });
  fireEvent.click(screen.getByText("Table"));
  const el = screen.getByLabelText("Draft content");
  expect(el.querySelectorAll("tr")).toHaveLength(4);
  expect(el.querySelectorAll("th")).toHaveLength(2);
  fireEvent.click(screen.getByText("Column left"));
  expect(el.querySelectorAll("th")).toHaveLength(3);
});
it("indexes Australian citations and exhibits across formatting without calling them placeholders", async () => {
  const content = [
    {
      type: "paragraph" as const,
      content: [
        { type: "text" as const, text: "[2024] ", marks: [{ type: "bold" as const }] },
        {
          type: "text" as const,
          text: "HCA 1 at [35]. Evidence Act 1995 (NSW) s 55(1). Exhibit AB-2.",
        },
      ],
    },
  ];
  render(
    <WritingDesk
      scope={scope}
      initial={{ ...initial, body: { type: "doc", content } }}
      destination="test"
      close={() => {}}
    />,
  );
  await screen.findByLabelText("Draft content");
  fireEvent.click(screen.getByText("References"));
  for (const ref of [
    "[2024] HCA 1",
    "at [35]",
    "Evidence Act 1995 (NSW)",
    "s 55(1)",
    "Exhibit AB-2.",
  ])
    expect(screen.getByText(ref.replace(/\.$/, ""))).toBeVisible();
  fireEvent.change(screen.getByLabelText("Reference type"), { target: { value: "Cases" } });
  expect(screen.queryByText("at [35]")).toBeNull();
  fireEvent.click(screen.getByText("Checks"));
  expect(screen.queryByText("Check placeholder")).toBeNull();
});
it("flags a skipped heading level and finds a template by its name", async () => {
  await desk();
  fireEvent.change(screen.getByLabelText("Paragraph style"), { target: { value: "4" } });
  fireEvent.click(screen.getByText("Review"));
  fireEvent.click(screen.getByText("Accessibility checks"));
  expect(screen.getByText(/Skipped heading level before/)).toBeVisible();
  cleanup();
  const { Drafting } = await import("./drafting");
  render(<Drafting matter={undefined} start={undefined} />);
  fireEvent.change(screen.getByLabelText("Search legal templates"), { target: { value: "bail" } });
  fireEvent.click(screen.getByLabelText("Preview Bail application"));
  expect(screen.getByText("Proposed conditions")).toBeVisible();
});
it("opens a copy with a fresh ID and no revision without overwriting the saved draft", async () => {
  const open = vi.fn();
  render(
    <WritingDesk
      openCopy={open}
      scope={scope}
      initial={initial}
      destination="test"
      close={() => {}}
    />,
  );
  await screen.findByText("Original letter");
  fireEvent.click(screen.getByText("File"));
  fireEvent.change(screen.getByLabelText("Copy title"), { target: { value: "Second letter" } });
  fireEvent.click(screen.getByText("Open as new copy"));
  expect(open.mock.calls[0]![0]).toMatchObject({
    revision: 0,
    title: "Second letter",
    body: { content: initial.body.content },
  });
  expect(open.mock.calls[0]![0].id).not.toEqual(initial.id);
  expect(save).not.toHaveBeenCalled();
});

it("saves changes with a comment, reopens and rejects without losing the thread", async () => {
  await desk();
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("Review");
  click("Track Changes");
  fireEvent.change(screen.getByLabelText("Find text"), { target: { value: "Original" } });
  fireEvent.change(screen.getByLabelText("Replace with"), { target: { value: "Revised" } });
  click("Find next");
  click("New comment");
  fireEvent.change(screen.getByLabelText("New comment"), { target: { value: "Check facts" } });
  click("Post comment");
  click("Replace");
  expect(screen.getByLabelText("Draft content")).toHaveTextContent("Revised letter");
  save.mockResolvedValueOnce({ revision: 3 });
  click("Save");
  await screen.findByText("Saved · v3");
  const body = save.mock.calls[0]![0].data.body;
  expect(body.attrs.review.changes).toHaveLength(1);
  expect(body.attrs.review.threads).toHaveLength(1);
  cleanup();
  render(
    <WritingDesk
      scope={scope}
      initial={{ ...initial, body, revision: 3 }}
      destination="test"
      close={() => {}}
    />,
  );
  await screen.findByLabelText("Draft content");
  click("Changes");
  click("Reject");
  expect(screen.getByLabelText("Draft content")).toHaveTextContent("Original letter");
  click("Comments");
  expect(screen.getByText("Check facts")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Write a reply"), { target: { value: "Checked" } });
  click("Reply");
  expect(screen.getByText("Checked")).toBeVisible();
  click("Resolve");
  fireEvent.click(screen.getByLabelText("Show resolved"));
  click("Reopen");
  expect(screen.getByText("Checked")).toBeVisible();
});

it("adds a contents block, heading cross-reference and editable footnotes", async () => {
  const body = {
    type: "doc" as const,
    content: [
      ...initial.body.content,
      {
        type: "heading" as const,
        attrs: { level: 1 },
        content: [{ type: "text" as const, text: "Orders sought" }],
      },
    ],
  };
  render(
    <WritingDesk
      scope={scope}
      initial={{ ...initial, body }}
      destination="test"
      close={() => {}}
    />,
  );
  const el = await screen.findByLabelText("Draft content");
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("References");
  click("Cross-reference");
  click("Insert · Orders sought");
  expect(el.querySelector(".heading-link")).toHaveAttribute("data-label", "Orders sought");
  click("Footnotes");
  fireEvent.change(screen.getByLabelText("Footnote text"), { target: { value: "Case authority" } });
  click("Insert footnote");
  expect(el.querySelector(".document-notes")).toHaveTextContent("Case authority");
  fireEvent.change(screen.getByLabelText("Edit note 1"), { target: { value: "Pinpoint 21" } });
  click("Update note");
  click("Table of contents");
  click("Insert at start");
  expect(el.querySelector(".auto-contents")).toHaveTextContent("Orders sought");
  expect(el.querySelector(".document-notes")).toHaveTextContent("Pinpoint 21");
  save.mockResolvedValueOnce({ revision: 3 });
  click("Save");
  await screen.findByText("Saved · v3");
  const saved = save.mock.calls[0]![0].data.body;
  expect(saved.content[0].type).toBe("contents");
  expect(saved.content[2].attrs.anchor).toBeTruthy();
  cleanup();
  render(
    <WritingDesk
      scope={scope}
      initial={{ ...initial, body: saved, revision: 3 }}
      destination="test"
      close={() => {}}
    />,
  );
  const again = await screen.findByLabelText("Draft content");
  expect(again.querySelector(".auto-contents")).toHaveTextContent("Orders sought");
  expect(again.querySelector(".document-notes")).toHaveTextContent("Pinpoint 21");
  expect(again.querySelector(".heading-link")).toHaveAttribute("data-label", "Orders sought");
});

it("renumbers converted notes and marks a removed bookmark target", async () => {
  await desk();
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const el = screen.getByLabelText("Draft content");
  click("References");
  click("Bookmarks");
  fireEvent.change(screen.getByLabelText("Bookmark name"), { target: { value: "Instructions" } });
  click("Add bookmark");
  click("Cross-reference");
  click("Insert · Instructions");
  expect(el.querySelector(".heading-link")).toHaveAttribute("data-label", "Instructions");
  click("Bookmarks");
  click("Remove bookmark");
  expect(el.querySelector(".heading-link")).toHaveAttribute(
    "data-label",
    "[Missing or ambiguous heading]",
  );
  click("Footnotes");
  fireEvent.change(screen.getByLabelText("Footnote text"), { target: { value: "Source A" } });
  click("Insert footnote");
  click("Convert to endnote");
  click("Endnotes");
  expect(el.querySelector(".note-marker")).toHaveAttribute("data-label", "E1");
  expect(screen.getByLabelText("Edit note 1")).toHaveValue("Source A");
});

it("requires a review acknowledgement before printing or making clean output", async () => {
  const open = vi.fn();
  const body = {
    ...initial.body,
    attrs: {
      review: {
        tracking: true,
        changes: [
          {
            by: "Reviewer",
            at: "2027-01-01T00:00:00.000Z",
            index: 0,
            count: 1,
            before: [
              { type: "paragraph" as const, content: [{ type: "text" as const, text: "Earlier" }] },
            ],
          },
        ],
        threads: [],
      },
    },
  };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  try {
    render(
      <WritingDesk
        openCopy={open}
        scope={scope}
        initial={{ ...initial, body }}
        destination="test"
        close={() => {}}
      />,
    );
    await screen.findByLabelText("Draft content");
    fireEvent.click(screen.getByLabelText("Print or save PDF"));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("1 pending change group"));
    expect(print).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Word", exact: true }));
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Download Word document"));
    fireEvent.click(screen.getByText("File"));
    fireEvent.click(screen.getByText("Print / Save PDF"));
    expect(print).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Download plain text"));
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Download plain text"));
    fireEvent.change(screen.getByLabelText("Copy title"), { target: { value: "Clean copy" } });
    fireEvent.click(screen.getByLabelText("Current text without comments or revision history"));
    fireEvent.click(screen.getByText("Open as new copy"));
    expect(open).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByText("Print / Save PDF"));
    expect(print).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Open as new copy"));
    expect(open.mock.calls[0]![0].body.attrs?.review).toBeUndefined();
    expect(screen.getByLabelText("Draft content")).toHaveTextContent("Original letter");
  } finally {
    confirm.mockRestore();
    print.mockRestore();
  }
});
