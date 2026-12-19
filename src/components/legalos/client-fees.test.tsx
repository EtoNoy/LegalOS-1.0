import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClientFees } from "./client-fees";
const load = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ firm: { id: "firm" }, userId: "user", role: "owner" }));
vi.mock("./firm-context", () => ({ useFirm: () => session }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => load }));
vi.mock("@/lib/legalos/client-fees.functions", () => ({ getClientFees: load }));
afterEach(() => {
  cleanup();
  load.mockReset();
  session.role = "owner";
});
const row = {
  currency: "AUD",
  outstanding_cents: "9007199254740993",
  overdue_cents: "11",
  open_invoices: 201,
  overdue_invoices: 1,
};
function fixture() {
  const client = new QueryClient();
  const view = () => (
    <QueryClientProvider client={client}>
      <ClientFees clientId="client" matterId="matter" />
    </QueryClientProvider>
  );
  const mounted = render(view());
  return () => mounted.rerender(view());
}
it("renders exact grouped balances above the safe integer boundary", async () => {
  load.mockResolvedValue([row, { ...row, currency: "NZD" }]);
  const rerender = fixture();
  expect(await screen.findByText("AUD 90,071,992,547,409.93 · 201 open")).toBeTruthy();
  expect(screen.getByText("NZD 0.11 · 1 overdue")).toBeTruthy();
  expect(load.mock.calls[0]![0].data).toMatchObject({
    firmId: "firm",
    clientId: "client",
    matterId: "matter",
  });
  session.role = "staff";
  rerender();
  expect(screen.queryByText(/AUD/)).toBeNull();
});
it("does not request billing for staff", () => {
  session.role = "staff";
  fixture();
  expect(load).not.toHaveBeenCalled();
});
it("distinguishes an error from a confirmed empty balance", async () => {
  load.mockRejectedValueOnce(new Error("denied")).mockResolvedValueOnce([]);
  fixture();
  fireEvent.click(await screen.findByText("Retry"));
  expect(await screen.findByText("None")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(2);
});
