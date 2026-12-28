const keep = '__unchanged__';
export const initialBulk = { category: keep, status: keep, client: keep, matter: keep, folder: keep };

type Filing = { client_id: string | null; matter_id: string | null; folder_id?: string | null };

// Use the same scope for folder choices and the actual update.
export function bulkDestination(doc: Filing, change: typeof initialBulk, matter?: Pick<Filing, 'client_id'>) {
  const oldClient = doc.client_id ?? '';
  const oldMatter = doc.matter_id ?? '';
  const clientId = change.client !== keep ? change.client
    : change.matter !== keep && change.matter ? matter?.client_id ?? '' : oldClient;
  const matterId = change.matter !== keep ? change.matter : clientId === oldClient ? oldMatter : '';
  const changed = clientId !== oldClient || matterId !== oldMatter;
  const folderId = change.folder !== keep ? change.folder : changed ? '' : doc.folder_id ?? '';
  return { clientId, matterId, folderId };
}
