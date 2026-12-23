import { expect, it } from 'vitest';
import { bulkDestination, initialBulk } from './bulk-filing';

const doc = { client_id: 'a', matter_id: 'm', folder_id: 'f' };
it('keeps filing when editing only metadata', () => {
  expect(bulkDestination(doc, { ...initialBulk, category: 'letter' }))
    .toEqual({ clientId: 'a', matterId: 'm', folderId: 'f' });
});
it('clears the old matter and folder when changing clients', () => {
  expect(bulkDestination(doc, { ...initialBulk, client: 'b' }))
    .toEqual({ clientId: 'b', matterId: '', folderId: '' });
});
it('uses the selected matter’s client and explicit folder', () => {
  expect(bulkDestination(doc, { ...initialBulk, matter: 'n', folder: 'g' }, { client_id: 'b' }))
    .toEqual({ clientId: 'b', matterId: 'n', folderId: 'g' });
});
