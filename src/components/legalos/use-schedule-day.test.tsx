import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useScheduleDay } from "./use-schedule-day";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it.each([
  ["2026-10-03T14:00:00Z", 23, "2026-10-04", "2026-10-05"],
  ["2026-04-04T13:00:00Z", 25, "2026-04-05", "2026-04-06"],
] as const)("rolls over at Sydney midnight from %s", (start, hours, before, after) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(start));
  const { result, unmount } = renderHook(useScheduleDay);
  act(() => vi.advanceTimersByTime(hours * 3600000 - 1));
  expect(result.current).toBe(before);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current).toBe(after);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
it("resynchronizes after a suspended tab misses multiple midnights", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00Z"));
  const { result } = renderHook(useScheduleDay);
  vi.setSystemTime(new Date("2026-01-05T14:00Z"));
  act(() => window.dispatchEvent(new Event("pageshow")));
  expect(result.current).toBe("2026-01-06");
});
