import { createContext, useContext } from 'react';

export type SearchDestination = 'clients' | 'matters' | 'documents' | 'tasks' | 'communications';
export type GlobalSearchRequest = {
  id: string;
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
