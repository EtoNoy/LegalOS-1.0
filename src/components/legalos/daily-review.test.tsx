import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import DailyReview from "./daily-review";
const call = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/legalos/ai/daily.functions", () => ({ dailyBrief: call }));
afterEach(() => {
  cleanup();
  call.mockReset();
});
function setup() {
  const open = vi.fn();
  const preview = {
    matter: { title: "Civil" },
    enabled: true,
    provider: "provider",
    model: "test",
    digest: "proof",
    flags: [{ text: "Check timing", refs: ["S1", "S2"] }],
    sources: [
      { kind: "Task", label: "Task", target: "t", content: "Check date" },
      { kind: "Document", label: "Listing", page: 4, target: "d", content: "Notice issued" },
    ],
  };
  call.mockResolvedValueOnce(preview);
  render(
    <DailyReview firmId="f" matterId="m" zone="UTC" back={() => {}} open={open} plan={() => {}} />,
  );
  return { open, preview };
}
it("requires review and sends only the scope and digest on confirmation", async () => {
  const { open, preview } = setup();
  const generate = await screen.findByText("Generate cited briefing");
  expect(generate).toBeDisabled();
  fireEvent.click(screen.getByText("S2"));
  expect(document.activeElement).toHaveTextContent("Listing");
  fireEvent.click(screen.getByText("Open document"));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: "d", destination: "documents" }));
  fireEvent.click(screen.getByRole("checkbox"));
  call.mockResolvedValueOnce({ ...preview, answer: "Check [S2]" });
  fireEvent.click(generate);
  await screen.findByText("Check [S2]");
  expect(call.mock.calls[1]?.[0].data).toEqual({
    firmId: "f",
    matterId: "m",
    zone: "UTC",
    reviewed: "proof",
  });
});
it("clears previous sources if access fails and never retries generation automatically", async () => {
  setup();
  fireEvent.click(await screen.findByRole("checkbox"));
  call.mockRejectedValueOnce(Error());
  fireEvent.click(screen.getByText("Generate cited briefing"));
  await screen.findByRole("alert");
  expect(screen.queryByText("Notice issued")).toBeNull();
  call.mockRejectedValueOnce(Error());
  fireEvent.click(screen.getByText("Refresh sources"));
  await screen.findByRole("alert");
  expect(call.mock.calls[2]?.[0].data.reviewed).toBeUndefined();
});
