import { it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ActionPlan from "./action-plan";
const call = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/ai/actions.functions", () => ({ askActions: call }));
afterEach(() => {
  cleanup();
  call.mockReset();
});
function setup() {
  call.mockResolvedValue({ rows: [], ids: [] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ActionPlan
        firmId="f"
        matterId="m"
        name="Sample"
        prompt="court hearing"
        zone="Australia/Sydney"
        back={() => {}}
      />
    </QueryClientProvider>,
  );
}
function review() {
  for (const i of [1, 2, 3])
    fireEvent.change(screen.getByLabelText("Deadline " + i), {
      target: { value: "2099-01-02T14:00" },
    });
  fireEvent.click(screen.getByText("Review plan"));
}
it("requires valid future dates and a separate approval with local time conversion", async () => {
  setup();
  await screen.findByText("No decisions yet.");
  expect(screen.getByLabelText("Task 1")).toHaveValue(
    "Verify listing details against the latest court notice",
  );
  fireEvent.click(screen.getByText("Review plan"));
  expect(screen.getByRole("alert")).toHaveTextContent("future deadline");
  review();
  expect(call).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Approve and create tasks"));
  await screen.findByText(/3 tasks created and assigned/);
  const d = call.mock.calls[1]?.[0].data.decision;
  expect(d.approve).toBe(true);
  expect(d.steps[0].due_at).toBe("2099-01-02T03:00:00.000Z");
});
it("retries only the same declined decision after lost acknowledgement", async () => {
  setup();
  await screen.findByText("No decisions yet.");
  review();
  call.mockRejectedValueOnce(Error());
  fireEvent.click(screen.getByText("Decline and record"));
  fireEvent.click(await screen.findByText("Retry same decision"));
  await screen.findByText(/Declined. No tasks created/);
  expect(call.mock.calls[1]?.[0].data.decision.approve).toBe(false);
  expect(call.mock.calls[2]?.[0]).toEqual(call.mock.calls[1]?.[0]);
});
