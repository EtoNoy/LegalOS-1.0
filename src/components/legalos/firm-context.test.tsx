import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { workspaceQuery } from "@/lib/legalos/firm-queries";
import { FirmProvider } from "./firm-provider";
import { useFirm } from "./firm-context";
import { SidebarFirm } from "./sidebar-firm";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/legalos/firm.functions", () => ({ getWorkspace: load }));
afterEach(cleanup);

function Draft() {
  const { firm, switchFirm } = useFirm();
  const [text, update] = useState("");
  return (
    <>
      <span>{firm?.id}</span>
      <input value={text} onChange={(e) => update(e.target.value)} />
      <button onClick={() => switchFirm("b")}>Switch</button>
    </>
  );
}

function workspace(ids: string[], role = "owner") {
  return {
    userId: "one",
    firms: ids.map((id) => ({ id, name: "Firm " + id })),
    memberships: ids.map((firm_id) => ({ firm_id, role })),
  };
}

function setup() {
  const client = new QueryClient();
  load.mockResolvedValue(workspace(["a", "b"]));
  client.setQueryData(["workspace"], workspace(["a", "b"]));
  client.setQueryData(["crm", "a", "register"], ["client"]);
  client.setQueryData(["firm", "a", "documents"], ["private"]);
  render(
    <QueryClientProvider client={client}>
      <FirmProvider>
        <SidebarFirm />
        <Draft />
      </FirmProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "private" } });
  return client;
}

it("discards drafts and cached records when switching firms", () => {
  const client = setup();
  fireEvent.click(screen.getByText("Switch"));
  expect(screen.getByText("b")).toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(client.getQueryData(["firm", "a", "documents"])).toBeUndefined();
  expect(client.getQueryData(["crm", "a", "register"])).toBeUndefined();
});

it("keeps the selected firm across reordering but resets on access loss", async () => {
  const client = setup();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  load.mockResolvedValue(workspace(["b", "a"]));
  await client.fetchQuery(workspaceQuery);
  expect(screen.getByText("a")).toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("private");
  load.mockResolvedValue(workspace(["b"]));
  await client.fetchQuery(workspaceQuery);
  await screen.findByText("b");
  expect(screen.getByRole("textbox")).toHaveValue("");
});

it("clears open editors on a role change within the firm", async () => {
  const client = setup();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  load.mockResolvedValue(workspace(["a", "b"], "staff"));
  await client.fetchQuery(workspaceQuery);
  expect(client.getQueryData(["crm", "a", "register"])).toBeUndefined();
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue(""));
});

it("switches firms from the sidebar and clears private records and drafts", () => {
  const client = setup();
  const selector = screen.getByRole("combobox", { name: "Current firm" });
  expect(selector).toHaveDisplayValue("Firm a");
  expect(screen.getAllByRole("option")).toHaveLength(2);
  fireEvent.change(selector, { target: { value: "b" } });
  expect(screen.getByRole("combobox")).toHaveDisplayValue("Firm b");
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(client.getQueryData(["firm", "a", "documents"])).toBeUndefined();
});

it.each(["owner", "solicitor", "staff"])(
  "shows plain firm text for a single %s membership",
  async (role) => {
    const client = setup();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    load.mockResolvedValue(workspace(["b"], role));
    await client.fetchQuery(workspaceQuery);
    expect(await screen.findByText("Firm b", { selector: "span" })).toBeVisible();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("Firm a")).toBeNull();
    load.mockResolvedValue(workspace(["a", "b"], role));
    await client.fetchQuery(workspaceQuery);
    expect(await screen.findByRole("combobox")).toHaveDisplayValue("Firm b");
  },
);

it("shows an empty state without an unusable selector when all memberships are lost", async () => {
  const client = setup();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  load.mockResolvedValue(workspace([]));
  await client.fetchQuery(workspaceQuery);
  expect(await screen.findByText("No firm selected")).toBeVisible();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByRole("textbox")).toHaveValue("");
});
