import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, it, vi, expect } from "vitest";
import { MatterSearch } from "./matter-search";

const { search, download } = vi.hoisted(() => ({ search: vi.fn(), download: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/ai/search.functions", () => ({ searchMatter: search }));
vi.mock("@/lib/legalos/firm.functions", () => ({ createFirmDocumentVersionDownloadUrl: download }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const result = {
  searched: 1,
  total: 2,
  more: true,
  matter: { title: "Smith" },
  enabled: true,
  passages: [
    {
      content: "Witness statement",
      source: {
        documentName: "Brief",
        documentVersionId: "v2",
        chunkId: "chunk",
        sourceId: "S1",
        heading: "Page 2",
      },
    },
  ],
};
function submit() {
  render(<MatterSearch firmId="f" matterId="m" />);
  fireEvent.change(screen.getByLabelText("Question or keywords"), { target: { value: "witness" } });
  fireEvent.click(screen.getByText("Search documents"));
}
it("separates search and generation, displays coverage and downloads the cited revision", async () => {
  search
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce({ ...result, answer: "Review this", cited: ["S1"] });
  download.mockRejectedValueOnce(Error("private path"));
  submit();
  await screen.findByText("Witness statement");
  expect(screen.getByRole("status")).toHaveTextContent("1 of 2");
  expect(search.mock.calls[0]?.[0].data).toEqual({
    firmId: "f",
    matterId: "m",
    prompt: "witness",
    generate: false,
  });
  fireEvent.click(screen.getByText("Generate answer"));
  await screen.findByText("Review this");
  expect(search.mock.calls[1]?.[0].data.generate).toBe(true);
  fireEvent.click(screen.getByText("Download cited version"));
  expect(download).toHaveBeenCalledWith({ data: { firmId: "f", versionId: "v2" } });
  expect(await screen.findByRole("alert")).not.toHaveTextContent("private path");
  fireEvent.change(screen.getByLabelText("Question or keywords"), {
    target: { value: "different" },
  });
  expect(screen.queryByText("Review this")).toBeNull();
});
it("does not offer generation without retrieved evidence", async () => {
  search.mockResolvedValueOnce({ ...result, passages: [] });
  submit();
  await screen.findByText(/No matching passages/);
  expect(screen.queryByText("Generate answer")).toBeNull();
});
