import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PracticeReview } from "./practice-review";
import { review } from "@/lib/legalos/practice-review";
const { load, create } = vi.hoisted(() => ({ load: vi.fn(), create: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/practice-review.functions", () => ({ loadPracticeReview: load }));
vi.mock("@/lib/legalos/firm.functions", () => ({ createFirmTasksBatch: create }));
const members = [{ id: "a", name: "Alex" }],
  now = "2026-01-01T00:00:00Z";
const report = {
  members,
  now,
  ...review(
    [{ id: "m", title: "Example", reference: "ABC", responsible_user_id: "a" }],
    [],
    [],
    [],
    members,
    "UTC",
    now,
    14,
  ),
};
async function setup() {
  load.mockResolvedValue(report);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PracticeReview firmId="f" zone="UTC" />
    </QueryClientProvider>,
  );
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review matters"));
  fireEvent.click(await screen.findByText("ABC Example"));
  fireEvent.click(screen.getByText("Prepare follow-ups"));
  fireEvent.change(screen.getByLabelText("Assign to"), { target: { value: "a" } });
  fireEvent.change(screen.getByLabelText("Review due in UTC"), {
    target: { value: "2099-01-01T09:00" },
  });
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("checks the current matter before writing the chosen tasks", async () => {
  await setup();
  create.mockResolvedValue({ created: 1 });
  fireEvent.change(screen.getByLabelText("Follow-up 1"), { target: { value: "Confirm advice" } });
  fireEvent.click(screen.getByText("Create 1 task"));
  await screen.findByText(/Created 1 follow-up/);
  expect(create).toHaveBeenCalledWith({
    data: {
      firmId: "f",
      matterId: "m",
      assigneeId: "a",
      tasks: [{ title: "Confirm advice", dueAt: "2099-01-01T09:00:00.000Z" }],
    },
  });
});
it("blocks stale work after a change to visibility", async () => {
  await setup();
  load.mockResolvedValueOnce({ ...report, boards: [] });
  fireEvent.click(screen.getByText("Create 1 task"));
  await screen.findByText(/Matter or assignment changed/);
  expect(create).not.toHaveBeenCalled();
});
