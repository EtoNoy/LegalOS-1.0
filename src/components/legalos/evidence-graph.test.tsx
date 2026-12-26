import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi, it, expect, afterEach } from "vitest";
import { EvidenceGraph } from "./evidence-graph";
import { decisionInput, graphPage } from "@/lib/legalos/ai/graph";
const { loadGraph, reviewClaim } = vi.hoisted(() => ({ loadGraph: vi.fn(), reviewClaim: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/legalos/ai/search.functions", () => ({ loadGraph, reviewClaim }));
const props = { firmId: crypto.randomUUID(), matterId: crypto.randomUUID(), open: vi.fn() };
const edge = {
  id: crypto.randomUUID(),
  version_id: crypto.randomUUID(),
  version_number: 2,
  name: "Brief.pdf",
  page: 4,
  ordinal: 7,
  captured: new Date().toISOString(),
  retired: null,
  live: true,
  claim: {
    subject: "Alex Lee",
    predicate: "represents",
    object: "Kelly Jones",
    quote: "Alex Lee represents Kelly Jones.",
  },
  decisions: [],
};
const page = graphPage.parse({ edges: [edge], canReview: true });
async function show() {
  render(<EvidenceGraph {...props} />);
  fireEvent.click(screen.getByText("Open evidence graph"));
  await screen.findByText("Alex Lee");
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("confirms, saves a versioned correction and reloads with history", async () => {
  loadGraph
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({
      ...page,
      edges: [
        {
          ...edge,
          decisions: [
            {
              revision: 1,
              reviewer: crypto.randomUUID(),
              decided: edge.captured,
              verdict: "corrected",
              correction: "Kelly Smith",
            },
          ],
        },
      ],
    });
  await show();
  fireEvent.click(screen.getByText("Correct value"));
  expect(screen.getByText("Confirm review")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Corrected value"), { target: { value: "Kelly Smith" } });
  expect(reviewClaim).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirm review"));
  await screen.findByText("Kelly Smith");
  const data = decisionInput.parse(reviewClaim.mock.calls[0]![0].data);
  expect(data).toMatchObject({
    expected: 0,
    verdict: "corrected",
    edge: edge.id,
    correction: "Kelly Smith",
  });
  expect(screen.getByText(/#1 · corrected/)).toBeInTheDocument();
  expect(screen.getByText(/Alex Lee represents Kelly Jones/)).toBeVisible();
});
it("prevents stale reviews and filters related links for read-only users", async () => {
  loadGraph
    .mockResolvedValueOnce({ ...page, canReview: false })
    .mockResolvedValueOnce({ ...page, edges: [{ ...edge, live: false }] });
  await show();
  expect(screen.queryByText("Reject")).toBeNull();
  fireEvent.click(screen.getByText("Alex Lee"));
  await screen.findByText(/Superseded ·/);
  expect(loadGraph.mock.calls[1]![0].data.filter).toBe("Alex Lee");
  expect(screen.queryByText("Approve original")).toBeNull();
  fireEvent.click(screen.getByText(/Brief.pdf · v2/));
  expect(props.open).toHaveBeenCalledWith(edge.version_id);
});
it("removes evidence on a failed save and never silently retries", async () => {
  loadGraph.mockResolvedValue(page);
  reviewClaim.mockRejectedValue(Error("revoked"));
  await show();
  fireEvent.click(screen.getByText("Reject"));
  fireEvent.click(screen.getByText("Confirm review"));
  await screen.findByRole("alert");
  expect(screen.queryByText("Alex Lee")).toBeNull();
  expect(reviewClaim).toHaveBeenCalledTimes(1);
});
it("loads subsequent pages and requests superseded evidence explicitly", async () => {
  loadGraph
    .mockResolvedValueOnce({
      ...page,
      edges: Array.from({ length: 26 }, () => ({ ...edge, id: crypto.randomUUID() })),
    })
    .mockResolvedValue({ canReview: true, edges: [] });
  render(<EvidenceGraph {...props} />);
  fireEvent.click(screen.getByText("Open evidence graph"));
  fireEvent.click(await screen.findByText("Next links"));
  await screen.findByText("Previous links");
  expect(loadGraph.mock.calls[1]![0].data.offset).toBe(25);
  fireEvent.click(screen.getByRole("checkbox"));
  await waitFor(() =>
    expect(loadGraph.mock.calls[2]![0].data).toMatchObject({ history: true, offset: 0 }),
  );
});
