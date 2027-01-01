import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { refreshTaskViews } from "./task-refresh";

it("invalidates all task surfaces only within the selected firm", async () => {
  const client = new QueryClient();
  const keys = [
    ["crm", "a", "client", "id"],
    ["crm", "a", "enquiry-follow-ups", "id"],
    ["crm", "a", "enquiry-register", "query"],
    ["crm", "a", "pipeline-quick-counts", "pipeline"],
    ...["task-workspace", "dashboard", "calendar-task-deadlines"].map((view) => [
      "firm",
      "a",
      view,
    ]),
  ];
  const other = [
    ["firm", "b", "dashboard"],
    ["crm", "b", "client"],
    ["firm", "a", "documents-library"],
  ];
  for (const key of [...keys, ...other]) client.setQueryData(key, {});
  await refreshTaskViews(client, "a");
  for (const key of keys) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  for (const key of other) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  client.clear();
});
