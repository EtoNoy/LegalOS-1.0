import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { PersonalSettings } from "./firm-settings";

const save = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("./firm-context", () => ({ useFirm: () => ({ userId: "user" }) }));
vi.mock("./intake-settings", () => ({}));
vi.mock("./firm-configuration-settings", () => ({}));
vi.mock("@/lib/legalos/requirements.functions", () => ({
  getFirmRequirementTemplates: vi.fn(),
  createFirmRequirementTemplate: vi.fn(),
  createFirmRequirementTemplateVersion: vi.fn(),
  updateFirmRequirementTemplateDraft: vi.fn(),
  publishFirmRequirementTemplateVersion: vi.fn(),
  applyFirmRequirementTemplateVersion: vi.fn(),
  getMatterRequirements: vi.fn(),
  createMatterRequirement: vi.fn(),
  updateMatterRequirement: vi.fn(),
  linkMatterRequirementSource: vi.fn(),
  detachMatterRequirementSource: vi.fn(),
}));
vi.mock("@/lib/legalos/firm.functions", () => ({
  getUserPreferences: async () => null,
  saveUserPreferences: save,
  updateProfile: vi.fn(),
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  save.mockReset();
  document.documentElement.classList.remove("dark");
});

async function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PersonalSettings />
    </QueryClientProvider>,
  );
  await screen.findByText(/All preferences are saved/);
}

it("keeps a newer density change while an earlier theme save completes", async () => {
  let resolve: () => void = () => {};
  save
    .mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValue(undefined);
  await setup();
  fireEvent.click(screen.getByText("Dark"));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 2500 });
  fireEvent.click(screen.getByText("Compact"));
  await act(async () => resolve());
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2), { timeout: 2500 });
  expect(save.mock.calls[1]?.[0].data).toMatchObject({ density: "compact", theme: "dark" });
  await screen.findByText(/Preferences saved to your account/);
});

it("retries a failed save on demand without requiring another change", async () => {
  save.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  await setup();
  fireEvent.click(screen.getByText("Compact"));
  fireEvent.click(await screen.findByText("Retry sync", {}, { timeout: 2500 }));
  await screen.findByText(/Preferences saved to your account/);
  expect(save).toHaveBeenCalledTimes(2);
});
