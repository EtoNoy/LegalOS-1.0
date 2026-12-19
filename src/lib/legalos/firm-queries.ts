import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { getWorkspace } from "./firm.functions";

type Workspace = Awaited<ReturnType<typeof getWorkspace>>;

export function clearFirmRecords(client: QueryClient) {
  for (const scope of ["firm", "crm"]) client.removeQueries({ queryKey: [scope] });
}

export const workspaceQuery = queryOptions({
  queryKey: ["workspace"],
  queryFn: async ({ client, signal }) => {
    const data = await getWorkspace();
    signal.throwIfAborted();
    const previous = client.getQueryData<Workspace>(["workspace"]);
    if (
      previous &&
      (previous.userId !== data.userId ||
        previous.memberships.some(
          (old) =>
            !data.memberships.some(
              (current) => current.firm_id === old.firm_id && current.role === old.role,
            ),
        ))
    ) {
      clearFirmRecords(client);
    }
    return data;
  },
  staleTime: 0,
});
