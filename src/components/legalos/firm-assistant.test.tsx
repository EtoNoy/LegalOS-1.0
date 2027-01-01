import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import FirmAssistant from "./firm-assistant";
const { attention, discover, evidence, open, review } = vi.hoisted(() => ({
  attention: vi.fn(),
  discover: vi.fn(),
  evidence: vi.fn(),
  open: vi.fn(),
  review: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/ai/search.functions", () => ({
  listAttention: attention,
  discoverWorkspace: discover,
  searchFirmEvidence: evidence,
}));
vi.mock("./matter-search", () => ({
  MatterSearch: ({ matterId, initialQuestion }: { matterId: string; initialQuestion: string }) => (
    <p>
      Scoped to {matterId} · {initialQuestion}
    </p>
  ),
}));
const row = {
  record: "r",
  target: "a",
  tab: "client",
  kind: "Client",
  title: "Alex",
  matter: null,
};
beforeEach(() => {
  discover.mockResolvedValue([row]);
  evidence.mockResolvedValue([
    {
      id: "d",
      version: "v",
      version_number: 2,
      ordinal: 1,
      page_number: 15,
      name: "Test.pdf",
      matter_id: "m",
      matter: "Civil",
      body: "Witness statement",
      is_ocr: true,
    },
  ]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
});
function setup(legal = true, page = false) {
  render(
    <FirmAssistant
      firmId="firm"
      page={page}
      open={open}
      legal={legal}
      reviewTask={review}
      counts={{
        overdueTasks: 3,
        newEnquiries: 2,
        unresolvedCourtDates: 1,
        canViewBilling: false,
        overdueInvoices: 777,
      }}
    />,
  );
}
function ask(value: string) {
  const box = screen.getByLabelText("Ask LegalOS");
  fireEvent.change(box, { target: { value } });
  fireEvent.keyDown(box, { key: "Enter" });
}
it("restricts staff to record discovery and opens the selected target", async () => {
  setup(false);
  expect(screen.queryByRole("checkbox")).toBeNull();
  ask("Find Alex");
  fireEvent.click(await screen.findByText("Alex"));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ destination: "clients", id: "a" }));
  expect(evidence).not.toHaveBeenCalled();
});
it("runs independent searches until context is explicitly selected", async () => {
  setup();
  ask("Alex");
  await screen.findByText("Alex", { selector: "button" });
  fireEvent.click(screen.getByText("Refine search"));
  ask("hearing");
  await screen.findByText("Alex hearing");
  expect(discover.mock.calls[1]?.[0].data).toEqual({ firmId: "firm", question: "Alex hearing" });
  ask("Other");
  await screen.findByText("Other");
  expect(discover.mock.calls[2]?.[0].data.question).toBe("Other");
  expect(evidence).not.toHaveBeenCalled();
});
it("keeps evidence available on partial failure and scopes AI to one matter", async () => {
  setup();
  discover.mockRejectedValueOnce(Error("private"));
  fireEvent.click(screen.getByRole("checkbox"));
  ask("Witness");
  await screen.findByText(/Record search unavailable/);
  expect(screen.getByText(/Page 15/)).toBeTruthy();
  expect(screen.getByText(/verify original/)).toBeTruthy();
  fireEvent.click(screen.getByText("Ask Matter AI"));
  await screen.findByText("Scoped to m · Witness");
  fireEvent.click(screen.getByText("Back to firm search"));
  fireEvent.click(screen.getByText("Open document"));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: "d", destination: "documents" }));
});
it("discards late responses after stop", async () => {
  let done: (data: unknown[]) => void = () => {};
  discover.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        done = resolve;
      }),
  );
  setup();
  ask("Find client");
  fireEvent.click(screen.getByText("Stop"));
  await act(async () => done([row]));
  expect(screen.queryByText("Alex")).toBeNull();
  expect(discover.mock.calls[0]?.[0].signal.aborted).toBe(true);
});
it("clears search on page hide", async () => {
  setup();
  ask("Find client");
  await screen.findByText("Alex");
  fireEvent(window, new Event("pagehide"));
  expect(screen.queryByText("Alex")).toBeNull();
});
it("uses the dashboard, never disclosing restricted counts", () => {
  setup();
  ask("How many overdue tasks?");
  expect(screen.getByText(/dashboard shows 3/)).toBeTruthy();
  ask("How many overdue invoices?");
  expect(screen.getByText(/total is unavailable/)).toBeTruthy();
  expect(screen.queryByText(/777/)).toBeNull();
  expect(discover).not.toHaveBeenCalled();
});
it("requires review for a task proposal", () => {
  setup();
  ask("Create a task to Review evidence");
  expect(review).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review task"));
  expect(review).toHaveBeenCalledWith("Review evidence");
  expect(discover).not.toHaveBeenCalled();
});
it("filters records and excerpts without another request", async () => {
  setup();
  fireEvent.click(screen.getByRole("checkbox"));
  ask("Find witness");
  fireEvent.click(await screen.findByText("Document text · 1"));
  expect(screen.queryByText("Alex")).toBeNull();
  expect(screen.getByText("Witness statement")).toBeTruthy();
  fireEvent.click(screen.getByText("Client · 1"));
  expect(screen.getByText("Alex")).toBeTruthy();
  expect(screen.queryByText("Witness statement")).toBeNull();
  expect(discover).toHaveBeenCalledTimes(1);
  expect(evidence).toHaveBeenCalledTimes(1);
});
it("clears sensitive text after inactivity", () => {
  vi.useFakeTimers();
  setup();
  fireEvent.change(screen.getByLabelText("Ask LegalOS"), { target: { value: "private text" } });
  act(() => vi.advanceTimersByTime(120001));
  expect(screen.getByLabelText("Ask LegalOS")).toHaveValue("");
  expect(screen.getByText("Search cleared for privacy.")).toBeTruthy();
});

it("follows a count with a live queue without sending it to document search", async () => {
  setup();
  attention.mockResolvedValueOnce([{ ...row, title: "Review brief", kind: "Task", tab: "task" }]);
  ask("How many overdue tasks do we have?");
  expect(screen.getByText(/dashboard shows 3/)).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox"));
  ask("Show them");
  fireEvent.click(await screen.findByText("Review brief"));
  expect(attention.mock.calls[0]?.[0].data).toEqual({ firmId: "firm", queue: "overdue tasks" });
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ destination: "tasks", id: "a" }));
  expect(evidence).not.toHaveBeenCalled();
  expect(discover).not.toHaveBeenCalled();
});
it("selects document scope only for evidence starters", () => {
  setup();
  fireEvent.click(screen.getByText("Explore evidence"));
  expect(screen.getByRole("checkbox")).toBeChecked();
  fireEvent.click(screen.getByText("Plan a task"));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(screen.getByLabelText("Ask LegalOS")).toHaveValue("Create a task to ");
});
it("keeps a private brief free of restricted billing figures", () => {
  setup(false);
  ask("What needs attention today?");
  expect(screen.getByText(/Firm attention summary/)).toHaveTextContent("3 · overdue tasks");
  expect(screen.queryByText(/777/)).toBeNull();
  expect(discover).not.toHaveBeenCalled();
});

const archive = vi.hoisted(() => vi.fn());
vi.mock("@/lib/legalos/ai/history.functions", () => ({ askHistory: archive }));
const entry = {
  id: "session",
  matter: null,
  title: null,
  questions: ["Find Alex"],
  at_time: "2026-12-31T00:00:00Z",
};
it("saves only user questions after review and retries with the original id", async () => {
  archive.mockResolvedValue({ rows: [], more: false });
  setup();
  ask("Find Alex");
  await screen.findByText("Alex");
  fireEvent.click(screen.getByText("History"));
  await screen.findByText("No saved conversations yet.");
  fireEvent.click(screen.getByText("Save current chat"));
  expect(archive).toHaveBeenCalledTimes(1);
  archive.mockRejectedValueOnce(Error("offline"));
  fireEvent.click(screen.getByText("Save questions"));
  await screen.findByText(/Could not confirm/);
  fireEvent.click(screen.getByText("Save questions"));
  await screen.findByText("Questions saved.");
  const data = archive.mock.calls[1]?.[0].data;
  expect(data).toEqual({
    action: "save",
    id: expect.any(String),
    firmId: "firm",
    questions: ["Find Alex"],
  });
  expect(archive.mock.calls[2]?.[0].data).toEqual(data);
});
it("restores prompts without automatically reading records or triggering actions", async () => {
  archive.mockResolvedValue({ rows: [entry], more: false });
  setup();
  fireEvent.click(screen.getByText("History"));
  fireEvent.click(await screen.findByText("Restore questions"));
  expect(screen.getByLabelText("Ask LegalOS")).toHaveValue("Find Alex");
  expect(discover).not.toHaveBeenCalled();
  expect(review).not.toHaveBeenCalled();
});
it("deletes a saved search only after confirmation", async () => {
  archive.mockResolvedValue({ rows: [entry], more: false });
  setup();
  fireEvent.click(screen.getByText("History"));
  fireEvent.click(await screen.findByText("Delete"));
  expect(archive).toHaveBeenCalledTimes(1);
  archive.mockResolvedValue({ rows: [], more: false });
  fireEvent.click(screen.getByText("Delete permanently"));
  await screen.findByText("No saved conversations yet.");
  expect(archive.mock.calls[1]?.[0].data).toMatchObject({ action: "delete", id: "session" });
});
it("searches history with a literal term and hides superseded results", async () => {
  archive
    .mockResolvedValueOnce({ rows: [entry], more: false })
    .mockResolvedValue({ rows: [], more: false });
  setup();
  fireEvent.click(screen.getByText("History"));
  await screen.findByText("Restore questions");
  fireEvent.change(screen.getByLabelText("Search your history"), { target: { value: "100%" } });
  expect(screen.queryByText("Find Alex")).toBeNull();
  await screen.findByText("No matching conversations.");
  expect(archive.mock.calls[1]?.[0].data.term).toBe("100%");
});

it("automatically ranks daily flags and opens the authorised queue", async () => {
  attention.mockResolvedValueOnce([{ ...row, title: "Review file", kind: "Task", tab: "task" }]);
  setup(false);
  const brief = screen.getByLabelText("Daily briefing");
  expect(brief).toHaveTextContent(/Confirm court outcomes.*Triage overdue tasks/);
  expect(brief).not.toHaveTextContent("777");
  fireEvent.click(screen.getByLabelText("Show overdue tasks"));
  expect(await screen.findByText("Review file")).toBeVisible();
  expect(attention.mock.calls[0]?.[0].data.queue).toBe("overdue tasks");
  expect(discover).not.toHaveBeenCalled();
});
it("asks for a matter choice when a checklist follow-up is ambiguous", async () => {
  discover.mockResolvedValueOnce(
    ["First", "Second"].map((title) => ({
      ...row,
      title,
      target: title,
      kind: "Matter",
      tab: "overview",
    })),
  );
  setup();
  ask("Find hearing");
  await screen.findByText("First");
  ask("Create an action plan");
  expect(screen.getByText(/Several matters match/)).toBeVisible();
  expect(discover).toHaveBeenCalledTimes(1);
  expect(review).not.toHaveBeenCalled();
});
it("resolves saved queue follow-ups without replaying a search until requested", async () => {
  archive.mockResolvedValue({
    rows: [{ ...entry, questions: ["Count overdue tasks", "Show them"] }],
    more: false,
  });
  attention.mockResolvedValue([]);
  setup();
  fireEvent.click(screen.getByText("History"));
  fireEvent.click(await screen.findByText("Restore questions"));
  expect(attention).not.toHaveBeenCalled();
  ask("Show them");
  await screen.findByText(/Current overdue tasks/);
  expect(attention.mock.calls[0]?.[0].data.queue).toBe("overdue tasks");
});

it("keeps the full page quiet and lets users include document text", () => {
  setup(true, true);
  expect(screen.getByText("How can I help?")).toBeTruthy();
  expect(screen.queryByText("Explore evidence")).toBeNull();
  expect(screen.queryByLabelText("Daily briefing")).toBeNull();
  const scope = screen.getByLabelText("Search scope or open Matter AI");
  fireEvent.change(scope, { target: { value: "documents" } });
  expect(scope).toHaveValue("documents");
});

it("keeps an unsent question when the user cancels a new chat", () => {
  setup(true, true);
  const box = screen.getByLabelText("Ask LegalOS");
  expect(screen.queryByText("New chat")).toBeNull();
  fireEvent.change(box, { target: { value: "Review the lease" } });
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    fireEvent.click(screen.getByText("New chat"));
    expect(box).toHaveValue("Review the lease");
    expect(box).toHaveFocus();
    fireEvent.click(screen.getByText("New chat"));
    expect(box).toHaveValue("");
    expect(screen.queryByText("New chat")).toBeNull();
  } finally {
    confirm.mockRestore();
  }
});
