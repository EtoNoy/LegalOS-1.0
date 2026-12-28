import { createContext, useContext } from 'react';

export type SearchDestination = 'drafting' | 'clients' | 'matters' | 'documents' | 'tasks' | 'communications';
export type GlobalSearchRequest = {
  id: string;
  tab?: 'overview' | 'preparation' | 'dates' | 'people' | 'tasks' | 'documents' | 'activity' | 'time' | 'billing';
  kind: string;
  title: string;
  destination: SearchDestination;
};

type GlobalSearchContextValue = {
  request: GlobalSearchRequest | null;
  clearRequest: () => void;
  openRecord: (request: GlobalSearchRequest) => void;
};

export const GlobalSearchContext = createContext<GlobalSearchContextValue>({
  request: null,
  clearRequest: () => undefined,
  openRecord: () => undefined,
});

export function useGlobalSearchRequest() {
  return useContext(GlobalSearchContext);
}
