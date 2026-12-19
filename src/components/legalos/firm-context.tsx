import { createContext, useContext, useState, type ReactNode } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { clearFirmRecords, workspaceQuery } from "@/lib/legalos/firm-queries";
import type { getWorkspace } from "@/lib/legalos/firm.functions";

type WorkspaceData = Awaited<ReturnType<typeof getWorkspace>>;
type Context = WorkspaceData & {
  firm: WorkspaceData["firms"][number] | undefined;
  role: string | undefined;
  switchFirm: (id: string) => void;
};

const FirmContext = createContext<Context | null>(null);

export function FirmProvider({ children }: { children: ReactNode }) {
  const { data } = useSuspenseQuery(workspaceQuery);
  const client = useQueryClient();
  const [selected, setSelected] = useState(data.firms[0]?.id);
  const firm = data.firms.find((item) => item.id === selected) ?? data.firms[0];
  const role = data.memberships.find((item) => item.firm_id === firm?.id)?.role;

  // Pin the fallback as well. Restoring a former membership or renaming
  // another firm should never change the workspace under an open form.
  if (selected !== firm?.id) setSelected(firm?.id);

  function switchFirm(id: string) {
    if (id === firm?.id || !data.firms.some((item) => item.id === id)) return;
    clearFirmRecords(client);
    setSelected(id);
  }

  // Query eviction alone leaves component state (drafts, previews, search
  // results and queued files) mounted across tenant boundaries.
  return (
    <FirmContext.Provider
      key={JSON.stringify([data.userId, firm?.id, role])}
      value={{ ...data, firm, role, switchFirm }}
    >
      {children}
    </FirmContext.Provider>
  );
}

export function useFirm() {
  const context = useContext(FirmContext);
  if (!context) throw new Error("Firm workspace unavailable");
  return context;
}
