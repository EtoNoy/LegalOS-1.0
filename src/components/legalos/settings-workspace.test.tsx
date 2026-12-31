import { FirmSettingsHistory, FirmConfigurationSettings } from "./firm-configuration-settings";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FirmSettings } from "./firm-settings";
import { attentionCount } from "./attention-count";

const state = vi.hoisted(() => ({
  role: "owner",
  panel: "",
  navigate: vi.fn(),
  save: vi.fn(),
  load: vi.fn(),
  members: vi.fn(),
  block: (): boolean => false,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: "a",
  useSearch: () => ({ panel: state.panel }),
  useNavigate: () => state.navigate,
  useBlocker: ({ shouldBlockFn }: { shouldBlockFn: () => boolean }) => {
    state.block = shouldBlockFn;
  },
}));
vi.mock("./firm-context", () => ({
  useFirm: () => ({ firm: { id: "one", name: "Test firm" }, role: state.role }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("./firm-requirement-templates", () => ({}));
vi.mock("./intake-settings", () => ({}));
vi.mock("@/lib/legalos/firm.functions", () => ({
  getFirmSettingsHistory: vi.fn(async () => [
    {
      id: "1",
      section: "practice",
      actor_name: "Alex",
      previous_value: {},
      new_value: { practiceAreas: "Secret value" },
      created_at: "2026-01-01",
    },
  ]),
  getFirmAuditHistory: vi.fn(async () => []),
  getFirmSettings: state.load,
  saveFirmSettings: state.save,
  getMembers: state.members,
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
function setup(panel = "", role = "owner") {
  state.panel = panel;
  state.role = role;
  state.load.mockResolvedValue({ practice: { practiceAreas: "Family" } });
  state.members.mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <FirmSettings />
    </QueryClientProvider>,
  );
  return client;
}
it("searches field labels and opens the only match with Enter", async () => {
  setup();
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "payment terms" } });
  expect(screen.getByText("Standard payment terms (days)")).toBeTruthy();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(state.navigate).toHaveBeenCalledWith({
    search: { panel: "billing" },
    hash: "setting-paymentTermsDays",
  });
  fireEvent.change(search, { target: { value: "xyz123" } });
  fireEvent.click(screen.getByText("Clear search"));
  expect(screen.getByText("Team & access")).toBeTruthy();
});
it("ignores an owner link for staff without fetching protected data", () => {
  setup("security", "staff");
  expect(screen.getByText("My preferences")).toBeTruthy();
  expect(screen.queryByText("Security & privacy")).toBeNull();
  expect(state.load).not.toHaveBeenCalled();
  expect(state.members).not.toHaveBeenCalled();
});
it("protects unsaved edits during refresh and can discard to the newest saved values", async () => {
  const client = setup("practice");
  await screen.findByText("Family");
  const field = screen.getByLabelText("Practice areas");
  fireEvent.change(field, { target: { value: "Property" } });
  vi.spyOn(window, "confirm").mockReturnValue(false);
  expect(state.block()).toBe(true);
  client.setQueryData(["firm", "one", "settings"], { practice: { practiceAreas: "Commercial" } });
  await screen.findByText(/Someone saved/);
  expect(screen.getByDisplayValue("Property")).toBeTruthy();
  fireEvent.click(screen.getByText("Save firm settings"));
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Discard edits"));
  expect(screen.getByText("Commercial")).toBeTruthy();
  expect(state.block()).toBe(false);
});
it("retains failed saves and retries just the active section", async () => {
  setup("practice");
  state.save.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce({});
  fireEvent.click(await screen.findByLabelText("Remove Family"));
  const field = screen.getByLabelText("Practice areas");
  fireEvent.change(field, { target: { value: " Probate " } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(screen.getByText("Probate")).toBeTruthy();
  fireEvent.click(screen.getByText("Save firm settings"));
  await screen.findByText("Offline");
  state.load.mockResolvedValue({ practice: { practiceAreas: "Probate" } });
  fireEvent.click(screen.getByText("Save firm settings"));
  await waitFor(() => expect(state.save).toHaveBeenCalledTimes(2));
  expect(state.save.mock.calls[1]?.[0].data).toMatchObject({
    firmId: "one",
    section: "practice",
    value: { practiceAreas: "Probate" },
  });
  await waitFor(() => expect(state.block()).toBe(false));
});
it("counts only visible alerts and respects billing access", () => {
  const counts = {
    canViewBilling: false,
    overdueInvoices: 20,
    newEnquiries: 8,
    overdueTasks: 4,
    unresolvedCourtDates: 2,
  };
  const flags = { billing: true, tasks: true, enquiries: false, court: true };
  expect(attentionCount(counts, flags)).toBe(6);
  expect(attentionCount({ ...counts, canViewBilling: true }, flags)).toBe(26);
  expect(attentionCount(counts, { ...flags, court: false, tasks: false })).toBe(0);
});

it.each([
  "branding",
  "practice",
  "workflows",
  "billing",
  "client_experience",
  "security",
  "documents",
] as const)("can initialise an empty %s section", async (section) => {
  state.load.mockResolvedValue({ [section]: {} });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <FirmConfigurationSettings section={section} />
    </QueryClientProvider>,
  );
  const submit = await screen.findByText("Save firm settings");
  await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(submit);
  await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
  expect(state.save.mock.calls[0]?.[0].data).toMatchObject({ firmId: "one", section });
});

it("filters history by readable field without displaying stored content", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FirmSettingsHistory />
    </QueryClientProvider>,
  );
  await screen.findByText(/Changed: Practice areas/);
  expect(screen.queryByText(/Secret value/)).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "missing" } });
  expect(screen.getByText("No matching changes")).toBeTruthy();
  fireEvent.click(screen.getByText("Firm activity"));
  await screen.findByText("No firm audit events yet");
});

it("confirms list entries, blocks duplicate saves and preserves the stored line format", async () => {
  setup("practice");
  await screen.findByText("Family");
  const input = screen.getByLabelText("Practice areas");
  const add = screen.getByLabelText("Add to Practice areas");
  const save = screen.getByText("Save firm settings");
  fireEvent.change(input, { target: { value: " family " } });
  expect(screen.getByText("Already added.")).toBeTruthy();
  fireEvent.click(add);
  fireEvent.click(save);
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Escape" });
  fireEvent.change(input, { target: { value: " Commercial " } });
  fireEvent.click(add);
  expect(screen.getByLabelText("Remove Commercial")).toBeTruthy();
  state.save.mockResolvedValueOnce({});
  fireEvent.click(save);
  await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
  expect(state.save.mock.calls[0]?.[0].data.value.practiceAreas).toBe("Family\nCommercial");
});

it("previews a pasted list and confirms it as individual preferences", async () => {
  setup("practice");
  await screen.findByText("Family");
  const input = screen.getByLabelText("Practice areas");
  fireEvent.paste(input, { clipboardData: { getData: () => "Tax\r\n\r\nHealth\n" } });
  expect(screen.getByText("Add 2")).toBeTruthy();
  expect(screen.queryByLabelText("Remove Tax")).toBeNull();
  fireEvent.click(screen.getByLabelText("Add to Practice areas"));
  expect(screen.getByLabelText("Remove Tax")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Remove Health"));
  expect(screen.queryByLabelText("Remove Health")).toBeNull();
  expect(screen.getByLabelText("Remove Family")).toBeTruthy();
});

it("hides previously loaded history when an owner loses access", async () => {
  const client = new QueryClient();
  const panel = () => (
    <QueryClientProvider client={client}>
      <FirmSettingsHistory />
    </QueryClientProvider>
  );
  state.role = "owner";
  const view = render(panel());
  await screen.findByText(/Changed: Practice areas/);
  state.role = "staff";
  view.rerender(panel());
  expect(view.container.textContent).toBe("");
  state.role = "owner";
});
