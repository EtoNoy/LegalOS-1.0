import { afterEach, expect, vi, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FirmEvidenceSearch } from "./firm-evidence-search";
const lookup = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/ai/search.functions", () => ({ searchFirmEvidence: lookup }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("searches only when requested, shows provenance and opens the document by ID", async () => {
  const open = vi.fn();
  lookup.mockResolvedValue([
    {
      name: "Witness statement",
      id: "doc",
      version: "rev",
      version_number: 3,
      matter: "Matter A",
      body: "The witness recalled a handover.",
      page_number: 47,
      ordinal: 55,
      is_ocr: true,
    },
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FirmEvidenceSearch open={open} firmId="firm" question="handover" />
    </QueryClientProvider>,
  );
  expect(lookup).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Search inside documents" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /Witness statement.*Matter A.*Page 47.*OCR/ }),
  );
  expect(lookup).toHaveBeenCalledWith({ data: { firmId: "firm", question: "handover" } });
  expect(open).toHaveBeenCalledWith({
    destination: "documents",
    kind: "Document",
    id: "doc",
    title: "Witness statement",
  });
});

it("keeps internal errors out of the search menu", async () => {
  lookup.mockRejectedValue(Error("sensitive details"));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FirmEvidenceSearch open={vi.fn()} firmId="firm" question="handover" />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button"));
  expect((await screen.findByRole("alert")).textContent).not.toContain("sensitive details");
});
it("filters by matter ID and removes excerpts on page hide", async () => {
  lookup.mockResolvedValue(
    ["Alpha", "Beta"].map((name) => ({
      name,
      id: name,
      version: name,
      matter_id: name,
      matter: name,
      ordinal: 1,
      body: "passage",
    })),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FirmEvidenceSearch open={vi.fn()} firmId="firm" question="handover" />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button"));
  fireEvent.change(await screen.findByRole("combobox"), { target: { value: "Beta" } });
  expect(screen.queryByRole("button", { name: /Alpha/ })).toBeNull();
  expect(screen.getByRole("button", { name: /Beta/ })).toBeTruthy();
  fireEvent(window, new Event("pagehide"));
  expect(screen.queryByText(/passage/)).toBeNull();
});

it("isolates OCR and disputed wording and resets that filter on matter change", async () => {
  lookup.mockResolvedValue([
    {
      id: "a",
      name: "Initial statement",
      matter_id: "x",
      matter: "First",
      body: "Girlfriend hit her boyfriend.",
      version: "a",
      ordinal: 1,
    },
    {
      id: "b",
      name: "Interview",
      matter_id: "x",
      matter: "First",
      body: "Girlfriend did not hit her boyfriend.",
      version: "b",
      ordinal: 1,
    },
    {
      id: "c",
      name: "Scanned record",
      matter_id: "z",
      matter: "Second",
      body: "Account",
      is_ocr: true,
      version: "c",
      ordinal: 1,
    },
    {
      id: "d",
      name: "Other record",
      matter_id: "z",
      matter: "Second",
      body: "Account",
      version: "d",
      ordinal: 1,
    },
  ]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FirmEvidenceSearch open={vi.fn()} firmId="firm" question="gf hitting her bf" />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button"));
  fireEvent.click(
    await screen.findByRole("button", { name: /Review OCR or disputed wording \(2\)/ }),
  );
  expect(screen.queryByText(/Initial statement/)).toBeNull();
  expect(screen.getByText(/Possible denial/)).toBeTruthy();
  expect(screen.getByText("Relationship")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "z" } });
  expect(screen.getByText(/Other record/)).toBeTruthy();
  expect(screen.queryByText(/Interview/)).toBeNull();
});
