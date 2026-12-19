import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { RegisterDocument } from "./register-document";
const load = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => load }));
vi.mock("@/lib/legalos/register-documents.functions", () => ({ findRegisterDocuments: load }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it("pages, searches and links outside initial choices without submitting a parent form", async () => {
  const submit = vi.fn(),
    change = vi.fn();
  const documents = Array.from({ length: 21 }, (_, i) => ({
    id: String(i),
    name: "File " + i,
    created_at: "2026-10-10",
  }));
  load
    .mockResolvedValueOnce({ documents: documents.slice(0, 20), total: 21 })
    .mockResolvedValue({ documents: documents.slice(20), total: 21 });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <form onSubmit={submit}>
        <RegisterDocument
          firmId="f"
          matterId="m"
          value="previous"
          documents={[]}
          label="Evidence file"
          change={change}
        />
      </form>
    </QueryClientProvider>,
  );
  expect(load).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Evidence file")).toHaveValue("previous");
  fireEvent.click(screen.getByText("Find across matter"));
  fireEvent.click(await screen.findByText("Next"));
  await screen.findByText("File 20");
  expect(load.mock.lastCall?.[0].data.offset).toBe(20);
  const input = screen.getByLabelText("Search all matter documents");
  fireEvent.change(input, { target: { value: "File 20" } });
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.click(await screen.findByLabelText("Link File 20"));
  expect(load.mock.lastCall?.[0].data).toEqual({
    offset: 0,
    search: "File 20",
    firmId: "f",
    matterId: "m",
  });
  expect(change).toHaveBeenCalledWith("20");
  expect(submit).not.toHaveBeenCalled();
});
