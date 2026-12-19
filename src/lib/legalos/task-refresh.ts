import type { QueryClient } from "@tanstack/react-query";

// Refresh both completion and conflict outcomes so a stale row cannot be retried blindly.
export async function refreshTaskViews(client: QueryClient, firmId: string) {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["crm", firmId] }),
    ...["task-workspace", "calendar-task-deadlines", "dashboard"].map((view) =>
      client.invalidateQueries({ queryKey: ["firm", firmId, view] }),
    ),
  ]);
}
