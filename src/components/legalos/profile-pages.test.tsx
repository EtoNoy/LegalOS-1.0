import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { ProfilePages } from "./profile-pages";
afterEach(cleanup);
it("keeps navigation available if a later page empties", () => {
  const change = vi.fn();
  render(
    <ProfilePages label="Invoices" shown={0} total={185} offset={200} size={200} change={change} />,
  );
  expect(screen.getByText("Next")).toBeDisabled();
  fireEvent.click(screen.getByText("Previous"));
  expect(change).toHaveBeenCalledWith(0);
});
it("uses actual returned rows for forward navigation", () => {
  const change = vi.fn();
  render(
    <ProfilePages
      label="Matters"
      shown={100}
      total={203}
      offset={100}
      size={100}
      change={change}
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("Matters 101–200 of 203");
  fireEvent.click(screen.getByText("Next"));
  expect(change).toHaveBeenCalledWith(200);
});
