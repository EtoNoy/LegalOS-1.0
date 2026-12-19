import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useTaskClock } from "./use-task-clock";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("rolls the query date at local midnight and catches up on focus", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 3, 23, 59, 58));
  const { result, unmount } = renderHook(() => useTaskClock());
  expect(result.current.todayStart).toBe(new Date(2026, 9, 3).toISOString());
  act(() => vi.advanceTimersByTime(2000));
  expect(result.current.todayStart).toBe(new Date(2026, 9, 4).toISOString());
  vi.setSystemTime(new Date(2026, 9, 5, 9));
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(result.current.todayStart).toBe(new Date(2026, 9, 5).toISOString());
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
