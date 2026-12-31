import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthScreen } from "./auth-screen";
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), Link: "a" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
afterEach(cleanup);

it("keeps the password hidden by default and clears it between account flows", () => {
  render(<AuthScreen />);
  const pass = screen.getByLabelText("Password") as HTMLInputElement;
  expect(pass.type).toBe("password");
  fireEvent.change(pass, { target: { value: "example only" } });
  fireEvent.click(screen.getByLabelText("Show password"));
  expect(pass.type).toBe("text");
  fireEvent.click(screen.getByText("Create account"));
  expect(screen.getByLabelText("Full name")).toBeTruthy();
  expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
  expect(screen.getByLabelText("Show password")).toBeTruthy();
  fireEvent.click(screen.getByText("Forgot password?"));
  expect(screen.queryByLabelText("Password")).toBeNull();
  expect(screen.getByText("Send reset link")).toBeTruthy();
});
it("allows the pattern to be paused without submitting the form", () => {
  render(<AuthScreen recovery />);
  fireEvent.click(screen.getByLabelText("Pause animation"));
  expect(screen.getByLabelText("Play animation")).toBeTruthy();
  expect(screen.getByLabelText("New password")).toBeTruthy();
  expect(screen.queryByLabelText("Email")).toBeNull();
});
