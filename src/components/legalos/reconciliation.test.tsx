import { afterEach, expect, it, vi } from "vitest";
import { render, fireEvent, screen, cleanup, act } from "@testing-library/react";
import { Reconciliation } from "./reconciliation";

const load = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => load }));
vi.mock("@/lib/legalos/reconciliation.functions", () => ({ getReconciliation: load }));
vi.mock("./schedule-zone", () => ({ useScheduleZone: () => "Australia/Sydney" }));
afterEach(() => {
  cleanup();
  load.mockReset();
});
const report = {
  records: [["record"]],
  groups: [{ currency: "AUD", method: "cash", count: 1, cents: 101 }],
};
function open() {
  const exportCsv = vi.fn();
  const view = render(<Reconciliation firmId={crypto.randomUUID()} exportCsv={exportCsv} />);
  fireEvent.click(screen.getByText("Reconcile payments by date"));
  return { ...view, exportCsv };
}
it("keeps comparison input local and rechecks access before export", async () => {
  load.mockResolvedValueOnce(report).mockRejectedValueOnce(new Error("Access denied"));
  const { exportCsv } = open();
  fireEvent.click(screen.getByText("Run report"));
  fireEvent.change(await screen.findByLabelText("AUD cash statement amount"), {
    target: { value: "1" },
  });
  expect(screen.getByText("0.01 short")).toBeTruthy();
  fireEvent.click(screen.getByText("Refresh and export CSV"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Access denied");
  expect(Object.keys(load.mock.calls[1]![0].data).sort()).toEqual(["firmId", "from", "to"]);
  expect(screen.queryByText("0.01 short")).toBeNull();
  expect(exportCsv).not.toHaveBeenCalled();
});
it.each(["date", "unmount"])("cancels stale downloads on %s", async (reason) => {
  let resolve!: (result: typeof report) => void;
  load.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const { exportCsv, unmount } = open();
  fireEvent.click(screen.getByText("Refresh and export CSV"));
  if (reason === "date")
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2020-01-01" } });
  else unmount();
  expect(load.mock.calls[0]![0].signal.aborted).toBe(true);
  await act(async () => resolve(report));
  expect(exportCsv).not.toHaveBeenCalled();
});
