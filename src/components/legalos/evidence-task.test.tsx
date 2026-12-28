import { afterEach, expect, vi, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EvidenceTask } from "./evidence-task";
const { save, list } = vi.hoisted(() => ({ save: vi.fn(), list: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/ai/search.functions", () => ({
  evidenceTask: save,
  evidenceAssignees: list,
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("creates only on confirmation and retries the same task locator after an uncertain save", async () => {
  const assignee = crypto.randomUUID(),
    firmId = crypto.randomUUID(),
    matterId = crypto.randomUUID();
  const source = {
    label: "Private deed · page 3",
    version: crypto.randomUUID(),
    generation: crypto.randomUUID(),
    ordinal: 4,
  };
  list.mockResolvedValue([{ id: assignee, name: "Solicitor" }]);
  save.mockRejectedValueOnce(Error()).mockResolvedValueOnce("ok");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EvidenceTask
        close={() => {}}
        initial="Review"
        firmId={firmId}
        matterId={matterId}
        source={source}
      />
    </QueryClientProvider>,
  );
  await screen.findByText("Solicitor");
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Assign to"), { target: { value: assignee } });
  fireEvent.click(screen.getByText("Create linked task"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Create linked task"));
  await screen.findByText("Task created");
  expect(save.mock.calls[0]![0].data).toEqual({
    task: expect.any(String),
    version: source.version,
    generation: source.generation,
    ordinal: 4,
    title: "Review",
    firmId,
    matterId,
    assignee,
    due: null,
  });
  expect(save.mock.calls[0]).toEqual(save.mock.calls[1]);
});
