import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReleaseNotice } from "./release-notice";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("announces a changed staging revision without reloading or removing the draft", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ commit: "b".repeat(40) }));
  vi.stubGlobal("fetch", fetch);
  render(
    <>
      <ReleaseNotice revision={"a".repeat(40)} />
      <input defaultValue="draft" />
    </>,
  );
  fireEvent.focus(window);
  await screen.findByText(/updated to bbbbbbbb/);
  fireEvent.click(screen.getByText("Dismiss"));
  expect(screen.getByDisplayValue("draft")).toBeTruthy();
  fireEvent.focus(window);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("leaves normal builds offline and provides manual recovery for chunk errors", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<ReleaseNotice />);
  fireEvent.focus(window);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent(window, new Event("vite:preloadError"));
  expect(screen.getByText("Reload")).toBeTruthy();
});
it("distinguishes an expired gate from a new release", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
  render(<ReleaseNotice revision={"a".repeat(40)} />);
  fireEvent.focus(window);
  expect(await screen.findByText(/access expired/)).toBeTruthy();
});
