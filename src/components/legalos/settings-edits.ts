import { createContext, useContext, useEffect } from "react";

export const SettingsEdits = createContext<Set<string> | null>(null);

export function useSettingsEdit(key: string, dirty: boolean) {
  const edits = useContext(SettingsEdits);
  useEffect(() => {
    if (dirty) edits?.add(key);
    return () => {
      edits?.delete(key);
    };
  }, [dirty, edits, key]);
}
