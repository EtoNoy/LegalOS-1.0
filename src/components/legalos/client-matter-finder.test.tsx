import { useState } from "react";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { RelatedMatter, ClientMatterFinder } from "./client-matter-finder";

const load = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => load }));
vi.mock("@/lib/legalos/crm.functions", () => ({ searchClientMatters: load }));
afterEach(() => {
  cleanup();
  load.mockReset();
});
const scope = { firmId: crypto.randomUUID(), clientId: crypto.randomUUID() };
const record = {
  id: crypto.randomUUID(),
  title: "Older matter",
  reference: "F-17",
  practice_area: "Family",
  status: "new",
};
const result = { total: 1, records: [record] };
it("selects a result outside the initial options without submitting a parent form", async () => {
  const submit = vi.fn();
  function Form() {
    const [value, setValue] = useState("");
    return (
      <form onSubmit={submit}>
        <RelatedMatter {...scope} required matters={[]} value={value} change={setValue} />
      </form>
    );
  }
  load.mockResolvedValue(result);
  render(<Form />);
  fireEvent.click(screen.getByText("Find a matter across all pages"));
  const input = screen.getByLabelText(/Title, reference/);
  fireEvent.change(input, { target: { value: "F-17" } });
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.click(await screen.findByText("Select"));
  expect(screen.getByLabelText("Related matter")).toHaveValue(record.id);
  expect(submit).not.toHaveBeenCalled();
  expect(load.mock.calls[0]![0].data).toEqual({
    ...scope,
    offset: 0,
    status: "all",
    search: "F-17",
  });
});
it("discards delayed results on client change", async () => {
  let finish!: (r: typeof result) => void;
  load.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const props = { ...scope, choose: vi.fn(), action: "Open" };
  const view = render(<ClientMatterFinder {...props} />);
  fireEvent.click(screen.getByText("Find a matter across all pages"));
  fireEvent.click(screen.getByText("Search all"));
  view.rerender(<ClientMatterFinder {...props} clientId={crypto.randomUUID()} />);
  expect(load.mock.calls[0]![0].signal.aborted).toBe(true);
  await act(async () => finish(result));
  expect(screen.queryByText(/Older matter/)).toBeNull();
});
