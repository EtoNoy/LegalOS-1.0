import { afterEach, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { analyseSources } from "@/lib/legalos/ai/comparison";
import { rank } from "@/lib/legalos/ai/extraction";
import { EvidenceTimeline } from "./evidence-timeline";
afterEach(cleanup);
function mount() {
  const texts = [
    "Notice N7 sent on 4 May 2026.",
    "Notice N7 received on 3 May 2026.",
    "Notice N7 received on 5 May 2026.",
  ];
  const passages = rank(
    texts.map((line, i) => ({
      file: {
        firmId: "f",
        matterId: "m",
        documentId: "d" + i,
        versionId: "v" + i,
        filename: "note.txt",
        name: "File " + i,
      },
      lines: [line],
    })),
    "notice",
    3,
  );
  const { accounts } = analyseSources(passages);
  const open = vi.fn();
  render(
    <EvidenceTimeline
      accounts={accounts}
      accountCount={accounts.length}
      sources={Object.fromEntries(
        passages.map(({ source: s }) => [
          s.sourceId,
          { version: s.documentVersionId, label: s.documentName, file: s.documentName },
        ]),
      )}
      open={open}
    />,
  );
  return open;
}
it("opens the source version and compares actual inversion participants across filters", () => {
  const open = mount();
  fireEvent.click(screen.getAllByText("Check order")[0]!);
  const pair = within(screen.getByLabelText("Pinned accounts"));
  expect(pair.getByText(/1 calendar day/)).toBeVisible();
  fireEvent.click(pair.getByText("File 1"));
  expect(open).toHaveBeenCalledWith("v1");
  fireEvent.change(screen.getByLabelText("Document"), { target: { value: "v2" } });
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(pair.getByText("File 0")).toBeVisible();
  fireEvent.click(screen.getByText("Clear comparison"));
  expect(screen.queryByLabelText("Pinned accounts")).toBeNull();
});
it("supports date bounds, reverse ordering, alternative accounts and invalid ranges", () => {
  mount();
  fireEvent.click(screen.getByText("Oldest first"));
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("5 May 2026");
  fireEvent.click(screen.getAllByText("Compare alternative")[0]!);
  expect(screen.getByLabelText("Pinned accounts")).toHaveTextContent("2 calendar days apart");
  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-05-04" } });
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-05-03" } });
  expect(screen.getByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByText("Reset filters"));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});
