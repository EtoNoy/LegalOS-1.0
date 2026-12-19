import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DocumentExport } from "./document-export";

const run = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/document-export.functions", () => ({ exportDocumentRegister: run }));
const request = {
  firmId: "114e957e-0fc0-4e01-8208-972b04a0eee8",
  expected: 245,
  search: "Advice",
  sortBy: "client",
  filters: {
    quickView: "final",
    clientId: "all",
    matterId: "",
    folderId: "",
    filingScope: "all",
    status: "all",
    category: "all",
    categoryGroup: "All documents",
    days: "all",
  },
};
afterEach(() => {
  cleanup();
  run.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("requests all pages and refuses partial results when the total changes", async () => {
  run.mockResolvedValue({ error: "changed" });
  render(<DocumentExport request={request} disabled={false} />);
  fireEvent.click(screen.getByText("Export CSV (245)"));
  await screen.findByText(/Records changed/);
  expect(run.mock.calls[0]?.[0].data).toEqual(request);
});

it("explains the export limit before requesting a file", () => {
  render(<DocumentExport request={{ ...request, expected: 1001 }} disabled={false} />);
  expect(screen.getByText("Export CSV")).toBeDisabled();
  expect(screen.getByText(/1,000 records/)).toBeTruthy();
  expect(run).not.toHaveBeenCalled();
});

it.each(["cancel", "scope change"])("discards late results on %s", async (action) => {
  let finish = (_value: unknown) => {};
  run.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const save = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: save });
  const { unmount } = render(<DocumentExport request={request} disabled={false} />);
  fireEvent.click(screen.getByText("Export CSV (245)"));
  if (action === "cancel") fireEvent.click(screen.getByText("Cancel export"));
  else unmount();
  expect(run.mock.calls[0]?.[0].signal.aborted).toBe(true);
  await act(async () => {
    finish({ csv: "private" });
  });
  expect(save).not.toHaveBeenCalled();
});
