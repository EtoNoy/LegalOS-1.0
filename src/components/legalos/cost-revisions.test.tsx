import { it, expect, vi, afterEach } from "vitest";
import { fireEvent, screen, render, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EstimateHistory, EstimateInbox } from "./cost-revisions";
const { load, save } = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/cost-revisions.functions", () => ({
  listRevisions: load,
  recordRevision: save,
}));
const scope = {
  firmId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  currency: "AUD",
};
const plan = { budget: 20000, billed: 0, extra: 1000, phases: [] };
const row = {
  scope,
  plan,
  id: "r",
  matter: "Sample",
  revision: 1,
  status: "pending",
  mine: false,
  total: 1000,
  submittedAt: "2026-01-01T10:00:00Z",
  submitted: "Alex",
  note: "Costs review",
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});
async function start(rows: unknown[], inbox = false, billed = 0) {
  const restore = vi.fn();
  load.mockResolvedValue({ rows, count: rows.length, asOf: Date.parse("2026-01-09T10:00:00Z") });
  render(
    <QueryClientProvider client={new QueryClient()}>
      {inbox ? (
        <EstimateInbox firmId={scope.firmId} />
      ) : (
        <EstimateHistory {...scope} plan={plan} billed={billed} restore={restore} />
      )}
    </QueryClientProvider>,
  );
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByText(inbox ? "Review submissions" : "Save or review estimate versions"),
  );
  await screen.findByText(/Internal review only/);
  return restore;
}
it("requires a reason and submits against the latest revision", async () => {
  await start([]);
  const button = screen.getByText("Submit version 1");
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Scope and reason/), { target: { value: "Advice" } });
  fireEvent.click(button);
  await screen.findByText(/Version submitted/);
  expect(save).toHaveBeenCalledWith({
    data: { ...scope, plan, note: "Advice", action: "submit", expected: 0 },
  });
});
it("shows an independent reviewer only the decision options and sends the exact version", async () => {
  await start([row], true);
  fireEvent.click(screen.getByText(/Sample · v1/));
  fireEvent.change(screen.getByLabelText("Decision note"), { target: { value: "Checked" } });
  fireEvent.click(screen.getByText("Approve internally"));
  await screen.findByText("Version 1 approved.");
  expect(save).toHaveBeenCalledWith({
    data: { ...scope, expected: 1, action: "approved", note: "Checked", plan: null },
  });
});
it("allows authors to withdraw but not approve", async () => {
  await start([{ ...row, mine: true }]);
  expect(screen.queryByText("Approve internally")).toBeNull();
  expect(screen.getByText("Withdraw my submission")).toBeDisabled();
});
it("keeps return available when invoices changed and restores a previous plan on confirmation", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const restore = await start([row], false, 5000);
  fireEvent.click(screen.getByText(/Sample · v1/));
  fireEvent.change(screen.getByLabelText("Decision note"), { target: { value: "Changed" } });
  expect(screen.getByText("Approve internally")).toBeDisabled();
  expect(screen.getByText("Return for changes")).toBeEnabled();
  fireEvent.click(screen.getByText("Load v1 into planner"));
  expect(restore).toHaveBeenCalledWith({ budget: "200.00", extra: "10.00", phases: [] });
});
it("shows waiting time and budget exceptions, then resets pagination for filters", async () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ ...row, id: String(i), total: 21000 }));
  load.mockResolvedValueOnce({ rows, count: 1032, asOf: Date.parse("2026-01-09T10:00:00Z") });
  await start([], true);
  expect(screen.getAllByText(/Waiting 8d/)).toHaveLength(10);
  expect(
    screen.getAllByText(/over estimate/, { selector: "strong.text-destructive" }),
  ).toHaveLength(10);
  fireEvent.click(screen.getByText("Next"));
  await screen.findByText("No matching revisions.");
  expect(load.mock.lastCall?.[0].data.offset).toBe(10);
  fireEvent.change(screen.getByLabelText(/Waiting time/), { target: { value: "7" } });
  await screen.findByText("No matching revisions.");
  fireEvent.change(screen.getByLabelText(/Currency/), { target: { value: "AUD" } });
  await screen.findByText("No matching revisions.");
  fireEvent.click(screen.getByLabelText(/Exclude my/));
  await screen.findByText("No matching revisions.");
  expect(load.mock.lastCall?.[0].data).toEqual({
    firmId: scope.firmId,
    pending: true,
    offset: 0,
    age: "7",
    currency: "AUD",
    excludeMine: true,
  });
});
