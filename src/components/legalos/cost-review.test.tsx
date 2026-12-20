vi.mock("@/lib/legalos/cost-revisions.functions", () => ({
  listRevisions: vi.fn(),
  recordRevision: vi.fn(),
}));
import { afterEach, it, vi, expect } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import { CostReview } from "./cost-review";
const load = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => load }));
vi.mock("@/lib/legalos/cost-review.functions", () => ({ loadCosts: load }));
const row = {
  id: "1",
  number: "INV1",
  status: "paid",
  currency: "AUD",
  issued_on: "2026-01-01",
  amount_cents: 5000,
  invoice_items: [{ description: "Advice", line_total_cents: 5000, position: 0 }],
  time_invoice_links: [],
};
const report = {
  matter: "Test",
  rows: [row, { ...row, id: "2", number: "INV2", currency: "GBP", amount_cents: 9000 }],
};
async function setup() {
  const remove = vi.fn();
  load.mockResolvedValue(report);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CostReview
        firmId="f"
        matterId="m"
        clientId="c"
        draft={{
          currency: "AUD",
          total: 5000,
          lines: [
            {
              id: "line",
              date: "2026-01-01",
              description: "Advice",
              wording: "General work",
              amount: 5000,
            },
          ],
          remove,
        }}
      />
    </QueryClientProvider>,
  );
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review costs"));
  await screen.findByText("AUD 100.00");
  return remove;
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});
it("keeps history searches separate from calculations and resets money inputs across currencies", async () => {
  await setup();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const estimate = screen.getByLabelText(/Agreed estimate/);
  fireEvent.change(estimate, { target: { value: "80" } });
  fireEvent.change(screen.getByLabelText("Search prior invoices"), { target: { value: "absent" } });
  expect(screen.getByText("Above estimate")).toBeVisible();
  expect(screen.getByText("AUD 100.00")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "GBP" } });
  expect(estimate).toHaveValue("");
  expect(screen.getAllByText("GBP 90.00")).toHaveLength(2);
  expect(screen.queryByText("Prior charge comparison")).toBeNull();
});
it("requires an explicit removal from the proposed draft", async () => {
  const remove = await setup();
  expect(screen.getByText(/Same wording/)).toBeVisible();
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Remove this entry from proposed draft"));
  expect(remove).toHaveBeenCalledWith("line");
});
it("stops stale exports", async () => {
  await setup();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  load.mockResolvedValue({ ...report, rows: [row] });
  fireEvent.click(screen.getByText("Export cost forecast CSV"));
  await screen.findByText(/invoice history changed/);
  expect(click).not.toHaveBeenCalled();
});
it("supports planning before the first invoice", async () => {
  load.mockResolvedValue({ matter: "New matter", rows: [] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CostReview firmId="f" matterId="m" clientId="c" />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("Review costs"));
  fireEvent.click(await screen.findByText("Add phase"));
  fireEvent.change(screen.getByLabelText("Phase 1"), { target: { value: "Advice" } });
  fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "1.5" } });
  fireEvent.change(screen.getByLabelText("Hourly rate with tax"), { target: { value: "300" } });
  expect(screen.getAllByText("AUD 450.00")).toHaveLength(2);
});
