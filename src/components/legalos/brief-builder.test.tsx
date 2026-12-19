import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { BriefBuilder } from "./brief-builder";

const { list, ticket, build } = vi.hoisted(() => ({
  list: vi.fn(),
  ticket: vi.fn(),
  build: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/legalos/brief.functions", () => ({ briefSources: list }));
vi.mock("@/lib/legalos/firm.functions", () => ({ createFirmDocumentDownloadUrl: ticket }));
vi.mock("@/lib/legalos/brief-assembly", () => ({ assembleBrief: build, AssemblyFailure: Error }));
const scope = { firmId: "firm", clientId: "client", matterId: "matter", userId: "user" };
const files = ["First", "Second"].map((name) => ({
  id: name,
  name,
  version: 1,
  size: 42,
  hash: name,
  versionId: name,
}));
const result = { files, total: 2, matter: { title: "Sample" } };
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});
async function select() {
  list.mockResolvedValue(result);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BriefBuilder {...scope} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByLabelText("Add First"));
  fireEvent.click(screen.getByLabelText("Add Second"));
}
it("keeps custom ranges with their exhibit on reorder and refuses stale sources before signing", async () => {
  await select();
  fireEvent.change(screen.getAllByLabelText("Source pages")[0]!, { target: { value: "2-3" } });
  fireEvent.click(screen.getAllByText("Down")[0]!);
  expect(screen.getAllByLabelText("Source pages")[1]).toHaveValue("2-3");
  list.mockResolvedValueOnce({
    ...result,
    files: [files[0], { ...files[1], versionId: "changed" }],
  });
  fireEvent.click(screen.getByText("Download indexed PDF"));
  await screen.findByText(/Access or source versions changed/);
  expect(list.mock.lastCall?.[0].data.ids).toEqual(["Second", "First"]);
  expect(ticket).not.toHaveBeenCalled();
  expect(build).not.toHaveBeenCalled();
});
it("discards assembled bytes if the final access check fails", async () => {
  await select();
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  build.mockResolvedValue(new Uint8Array([1]));
  list.mockResolvedValueOnce(result).mockRejectedValueOnce(Error("revoked"));
  fireEvent.click(screen.getByText("Download indexed PDF"));
  await screen.findByText(/Final access or version check failed/);
  expect(build).toHaveBeenCalledTimes(1);
  expect(download).not.toHaveBeenCalled();
});
