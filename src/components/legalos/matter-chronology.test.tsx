import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, cleanup, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MatterChronology } from "./matter-chronology";
const { load, add } = vi.hoisted(() => ({ load: vi.fn(), add: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/chronology.functions", () => ({ loadChronology: load }));
vi.mock("@/lib/legalos/crm.functions", () => ({ addClientActivity: add }));
const scope = { firmId: "f", matterId: "m", clientId: "c", zone: "Australia/Sydney" };
const rows = Array.from({ length: 31 }, (_, i) => ({
  key: String(i),
  day: "2025-01-01",
  time: "",
  title: "Exhibit " + i,
  detail: "",
  kind: "Evidence",
}));
async function start() {
  load.mockResolvedValue({ matter: { title: "T" }, rows });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MatterChronology {...scope} />
    </QueryClientProvider>,
  );
  await screen.findByText("Exhibit 0");
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("reviews selections across pages and refuses changed exports", async () => {
  await start();
  fireEvent.click(screen.getByText("Exhibit 0"));
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Exhibit 30"));
  fireEvent.click(screen.getByText(/Review selection/));
  fireEvent.click(screen.getByLabelText("Remove Exhibit 0"));
  load.mockResolvedValue({ matter: { title: "T" }, rows: rows.slice(0, 30) });
  fireEvent.click(screen.getByText("Export selected CSV (1)"));
  await screen.findByText(/Records changed/);
  expect(screen.getByText("Export selected CSV (0)")).toBeDisabled();
});
it("rejects ambiguous file note times and records an internal note at the intended instant", async () => {
  await start();
  fireEvent.click(screen.getByText("Add file note"));
  const input = screen.getByLabelText(/Occurred in/);
  fireEvent.change(input, { target: { value: "2025-04-06T02:15" } });
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Call" } });
  fireEvent.change(screen.getByLabelText("File note"), { target: { value: "Details" } });
  fireEvent.click(screen.getByText("Save file note"));
  await screen.findByText(/unambiguous/);
  expect(add).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "2025-04-06T03:15" } });
  fireEvent.click(screen.getByText("Save file note"));
  await waitFor(() =>
    expect(add).toHaveBeenCalledWith({
      data: {
        firmId: "f",
        matterId: "m",
        clientId: "c",
        occurredAt: "2025-04-05T17:15:00.000Z",
        channel: "internal_note",
        subject: "Call",
        body: "Details",
      },
    }),
  );
  await screen.findByText(/Note saved/);
});
