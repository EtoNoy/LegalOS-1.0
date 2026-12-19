import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { Receivables } from "./receivables";
const load = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => load }));
vi.mock("@/lib/legalos/receivables.functions", () => ({ loadReceivables: load }));
const first = {
  id: "a",
  client: "Test client",
  firm: "Firm",
  clientId: "client",
  currency: "AUD",
  number: "Invoice1",
  reference: "M1",
  due: "2025-01-01",
  issued: "2024-12-01",
  days: 32,
  band: 3,
  balance: 5000,
  paid: 100,
  total: 5100,
};
const rows = [
  first,
  { ...first, id: "b", number: "Invoice2", due: null, days: null, band: 0 },
  { ...first, id: "c", number: "Invoice3", currency: "GBP" },
];
async function setup() {
  load.mockResolvedValue(rows);
  const csv = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Receivables firmId="test" today="2025-02-02" exportCsv={csv} />
    </QueryClientProvider>,
  );
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review receivables"));
  await screen.findByText("Invoice1");
  return csv;
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("keeps the statement independent from ageing filters and excludes current fees from reminders", async () => {
  await setup();
  fireEvent.click(screen.getByText(/31–60 days/));
  expect(screen.queryByText("Invoice2")).toBeNull();
  fireEvent.click(screen.getByText("Statement"));
  expect(screen.getByText("Invoice2")).toBeVisible();
  expect(screen.queryByText("Invoice3")).toBeNull();
  fireEvent.click(screen.getByText("Draft overdue reminder"));
  const draft = await screen.findByLabelText(/Reminder draft/);
  expect((draft as HTMLTextAreaElement).value).toContain("Invoice1");
  expect((draft as HTMLTextAreaElement).value).not.toMatch(/Invoice2|Invoice3/);
  fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "GBP" } });
  expect(screen.queryByLabelText(/Reminder draft/)).toBeNull();
});
it("exports only matching records after fresh verification", async () => {
  const csv = await setup();
  fireEvent.change(screen.getByLabelText("Search receivables"), { target: { value: "Invoice2" } });
  fireEvent.click(screen.getByText("Export matches CSV"));
  await waitFor(() => expect(csv).toHaveBeenCalledTimes(1));
  expect(csv.mock.calls[0]![2]).toEqual([expect.arrayContaining(["Invoice2", "50.00"])]);
});
it("withholds changed or revoked exports", async () => {
  const csv = await setup();
  load.mockResolvedValueOnce([]);
  fireEvent.click(screen.getByText("Export matches CSV"));
  await screen.findByText(/Balances changed/);
  load.mockRejectedValue(Error("revoked"));
  fireEvent.click(screen.getByText("Export matches CSV"));
  await screen.findByRole("alert");
  expect(csv).not.toHaveBeenCalled();
  expect(screen.queryByText("Invoice1")).toBeNull();
});
