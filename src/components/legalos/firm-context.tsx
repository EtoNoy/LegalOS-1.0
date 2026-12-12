import { createContext, useContext, useState, type ReactNode } from 'react';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { workspaceQuery } from '@/lib/legalos/firm-queries';
import type { getWorkspace } from '@/lib/legalos/firm.functions';
type WorkspaceData = Awaited<ReturnType<typeof getWorkspace>>;
type Context = WorkspaceData & { firm: WorkspaceData['firms'][number] | undefined; role: string | undefined; switchFirm: (id: string) => void };
const FirmContext = createContext<Context | null>(null);
export function FirmProvider({ children }: { children: ReactNode }) {
  const { data } = useSuspenseQuery(workspaceQuery);
  const client = useQueryClient();
  const [selected, setSelected] = useState<string>();
  const firm = data.firms.find(item => item.id === selected) ?? data.firms[0];
  const role = data.memberships.find(item => item.firm_id === firm?.id)?.role;
  return <FirmContext.Provider value={{ ...data, firm, role, switchFirm: id => { client.removeQueries({ queryKey: ['firm'] }); setSelected(id); } }}>{children}</FirmContext.Provider>;
}
export function useFirm() { const context = useContext(FirmContext); if (!context) throw new Error('Firm workspace unavailable'); return context; }
