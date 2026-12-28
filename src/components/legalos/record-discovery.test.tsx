import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RecordDiscovery } from "./record-discovery";
import { discoveryTerms, discoveryRequest } from "@/lib/legalos/ai/discovery";
const lookup = vi.hoisted(() => ({ discoverWorkspace: vi.fn(), searchFirmEvidence: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/ai/search.functions", () => lookup);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function show(evidence = false) {
  const open = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RecordDiscovery
        includeEvidence={evidence}
        open={open}
        firmId="firm"
        question="find Smith hearing"
      />
    </QueryClientProvider>,
  );
  return open;
}
it("runs both searches only on request and routes related records through the parent", async () => {
  lookup.discoverWorkspace.mockResolvedValue([
    { kind: "Calendar event", record: "event", target: "matter", tab: "dates", title: "Hearing" },
    { kind: "Invoice", record: "invoice", target: "matter", tab: "billing", title: "INV-12" },
  ]);
  lookup.searchFirmEvidence.mockRejectedValue(Error("private"));
  const open = show(true);
  expect(lookup.discoverWorkspace).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /document text/ }));
  fireEvent.change(await screen.findByRole("combobox"), { target: { value: "Invoice" } });
  expect(screen.queryByText("Hearing")).toBeNull();
  fireEvent.click(screen.getByText("INV-12"));
  expect(open).toHaveBeenCalledWith(
    expect.objectContaining({ destination: "matters", tab: "billing", id: "matter" }),
  );
  expect(lookup.searchFirmEvidence).toHaveBeenCalledOnce();
  expect(screen.queryByText("private")).toBeNull();
});
it("keeps ordinary record discovery independent from evidence access", async () => {
  lookup.discoverWorkspace.mockResolvedValue([]);
  show();
  fireEvent.click(screen.getByRole("button", { name: "Search across records" }));
  await screen.findByRole("status");
  expect(lookup.searchFirmEvidence).not.toHaveBeenCalled();
});
it("preserves identifiers and recognises informal clues", () => {
  expect(discoveryTerms("please find INV-42")).toBe("INV-42");
  expect(discoveryTerms("gf hitting bf about their child")).toContain("slapped");
  expect(
    discoveryRequest({
      record: "r",
      target: "m",
      kind: "Draft",
      tab: "draft",
      matter: null,
      title: "Letter",
    }),
  ).toMatchObject({ destination: "drafting", id: "m" });
});
