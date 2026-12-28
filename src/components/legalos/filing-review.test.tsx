import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useFilingReview } from "./filing-review";

const validate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/legalos/document-file-signature", () => ({ validateNewUpload: validate }));
const reset = vi.fn();
function Review({ files, enabled = true }: { files: File[]; enabled?: boolean }) {
  const review = useFilingReview(files, enabled, reset);
  return (
    <>
      {review.controls}
      <button disabled={review.blocked}>Upload</button>
      <output data-testid="visible">{review.visible.map((f) => f.size).join(",")}</output>
    </>
  );
}
const files = [
  new File(["a"], "Brief.pdf"),
  new File(["bc"], "Brief.pdf"),
  new File(["xyz"], "Note.txt"),
];
const click = (name: string) => fireEvent.click(screen.getByText(name));
const uploadDisabled = () => (screen.getByText("Upload") as HTMLButtonElement).disabled;
afterEach(() => {
  cleanup();
  validate.mockReset();
  reset.mockReset();
});

it("searches the full queue without accidentally filing hidden entries", () => {
  const many = Array.from({ length: 14999 }, () => files[0]!).concat(files[2]!);
  render(<Review files={many} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: " NOTE " } });
  expect(screen.getByTestId("visible").textContent).toBe("3");
  expect(uploadDisabled()).toBe(true);
  click("Show all files");
  expect(uploadDisabled()).toBe(false);
  expect(validate).not.toHaveBeenCalled();
});

it("keeps same-name failures distinct and clears removed issues", async () => {
  validate.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("private path"));
  const view = render(<Review files={files} />);
  click("Check all files");
  await screen.findByText("Needs attention (1)");
  expect(screen.getByTestId("visible").textContent).toBe("2");
  expect(validate).toHaveBeenCalledTimes(3);
  click("Show all files");
  expect(uploadDisabled()).toBe(true);
  view.rerender(<Review files={[files[0]!, files[2]!]} />);
  expect(uploadDisabled()).toBe(false);
  expect(screen.getByText(/All files passed/)).toBeTruthy();
});

it.each(["cancel", "replace", "hide"])("ignores stale checks on %s", async (action) => {
  let finish!: () => void;
  validate.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(<Review files={files} />);
  click("Check all files");
  expect(uploadDisabled()).toBe(true);
  if (action === "cancel") click("Stop checking");
  else
    view.rerender(
      <Review files={action === "replace" ? files.slice(1) : files} enabled={action !== "hide"} />,
    );
  await act(async () => finish());
  expect(validate).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/All files passed/)).toBeNull();
  expect(uploadDisabled()).toBe(false);
});
