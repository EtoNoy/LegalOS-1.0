vi.mock("@/lib/legalos/cost-revisions.functions", () => ({
  listRevisions: vi.fn(),
  recordRevision: vi.fn(),
}));
import { afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { TimeBilling } from "./time-billing";
const { load, draft } = vi.hoisted(() => ({ load: vi.fn(), draft: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/cost-review.functions", () => ({ loadCosts: vi.fn() }));
vi.mock("@/lib/legalos/time-billing.functions", () => ({
  reviewTime: load,
  draftTimeInvoice: draft,
}));
const row = {
  id: "entry",
  matterId: "m",
  clientId: "c",
  client: "Client",
  matter: "Matter",
  date: "2026-01-01",
  author: "Test",
  minutes: 6,
  updated: "v1",
  description: "Internal strategy",
  link: null,
};
async function setup() {
  load.mockResolvedValue([
    row,
    {
      ...row,
      id: "linked",
      link: {
        currency: "GBP",
        minutes: 6,
        rate: 10000,
        updated: "v1",
        number: "INV1",
        status: "sent",
      },
    },
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TimeBilling
        firmId="f"
        today="2026-01-12"
        defaults={{ currency: "AUD", taxRate: 10, taxLabel: "GST", paymentInstructions: "Terms" }}
      />
    </QueryClientProvider>,
  );
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review billable time"));
  fireEvent.change(await screen.findByLabelText(/Indicative hourly rate/), {
    target: { value: "123.45" },
  });
  expect(screen.getByText(/GBP 100.00/)).toBeVisible();
  fireEvent.click(screen.getByText("Add to draft"));
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("omits internal descriptions, requires review after edits and creates only a draft", async () => {
  await setup();
  const confirm = screen.getByLabelText(/I checked prior/);
  fireEvent.click(confirm);
  fireEvent.change(screen.getByLabelText("Invoice wording"), { target: { value: "Advice" } });
  expect(screen.getByText("Create draft invoice")).toBeDisabled();
  fireEvent.click(confirm);
  draft.mockResolvedValue("INV2");
  fireEvent.click(screen.getByText("Create draft invoice"));
  await screen.findByText(/Draft INV2 saved/);
  expect(draft).toHaveBeenCalledWith({
    data: {
      firmId: "f",
      clientId: "c",
      matterId: "m",
      issued: "2026-01-12",
      tax: 10,
      currency: "AUD",
      notes: "Terms",
      lines: [{ id: "entry", updated: "v1", description: "Advice", rate: 12345 }],
    },
  });
});
it("refreshes a conflicting allocation and blocks another submission", async () => {
  await setup();
  load.mockResolvedValue([
    {
      ...row,
      link: {
        currency: "AUD",
        minutes: 6,
        rate: 10000,
        updated: "v1",
        number: "INV3",
        status: "draft",
      },
    },
  ]);
  draft.mockRejectedValue(Error("changed"));
  fireEvent.click(screen.getByLabelText(/I checked prior/));
  fireEvent.click(screen.getByText("Create draft invoice"));
  await screen.findByText(/A selected entry changed/);
  expect(screen.getByText("Create draft invoice")).toBeDisabled();
});
