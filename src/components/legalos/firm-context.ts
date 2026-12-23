import { createContext, useContext } from "react";
import type { getWorkspace } from "@/lib/legalos/firm.functions";

type WorkspaceData = Awaited<ReturnType<typeof getWorkspace>>;
type Context = WorkspaceData & {
  firm: WorkspaceData["firms"][number] | undefined;
  role: string | undefined;
  switchFirm: (id: string) => void;
};

export const FirmContext = createContext<Context | null>(null);

export function useFirm() {
  const context = useContext(FirmContext);
  if (!context) throw new Error("Firm workspace unavailable");
  return context;
}
