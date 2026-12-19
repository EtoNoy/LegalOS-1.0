import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { CustodyHistory } from "./custody-history";
const load = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => load }));
vi.mock("@/lib/legalos/evidence.functions", () => ({ getCustodyPage: load }));
afterEach(() => {
  cleanup();
  load.mockReset();
});
const scope = { firmId: "firm", matterId: "matter", evidenceId: "item" };
const row = {
  id: "one",
  event_type: "received",
  occurred_at: "2026-12-19T10:00:00Z",
  notes: "Receipt",
};
function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CustodyHistory {...scope} zone="Australia/Sydney" />
    </QueryClientProvider>,
  );
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(/View handling history/));
}
it("loads earlier handling events for just one exhibit", async () => {
  load
    .mockResolvedValueOnce({
      records: Array.from({ length: 50 }, (_, i) => ({ ...row, id: String(i) })),
      total: 51,
    })
    .mockResolvedValueOnce({ records: [{ ...row, notes: "Original receipt" }], total: 51 });
  open();
  fireEvent.click(await screen.findByText("Next"));
  expect(await screen.findByText("Original receipt")).toBeTruthy();
  expect(load.mock.calls[1]![0].data).toEqual({ ...scope, offset: 50 });
  expect(screen.getByText("Next")).toBeDisabled();
});
it("keeps access failures distinct from an empty custody history", async () => {
  load
    .mockRejectedValueOnce(new Error("access denied"))
    .mockResolvedValueOnce({ records: [], total: 0 });
  open();
  fireEvent.click(await screen.findByText("Retry"));
  expect(await screen.findByText("No handling events recorded yet.")).toBeTruthy();
});
