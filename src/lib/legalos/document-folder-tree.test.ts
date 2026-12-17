import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildDocumentFolderPathMap,
  getDocumentFolderBreadcrumbs,
  wouldCreateDocumentFolderCycle,
  countDocumentsInFolderTrees,
  getDocumentFolderDescendantIds,
  canNestDocumentFolder,
  getCompatibleDocumentFolderParents,
  getVisibleDocumentFolderIds,
} from './document-utils';

const folder = (id: string, parent_id: string | null, scope = 'client', client_id: string | null = 'client-1', matter_id: string | null = null) => ({
  id, name: id, parent_id, scope, client_id, matter_id,
});

describe('document folder hierarchy', () => {
  const folders = [
    folder('client-root', null),
    folder('client-child', 'client-root'),
    folder('client-grandchild', 'client-child'),
    folder('other-client', null, 'client', 'client-2'),
    folder('matter-root', null, 'matter', 'client-1', 'matter-1'),
    folder('matter-child', 'matter-root', 'matter', 'client-1', 'matter-1'),
    folder('firm-root', null, 'firm', null, null),
  ];

  it('only permits nesting within the exact same filing destination', () => {
    expect(canNestDocumentFolder(folders[1]!, folders[0]!)).toBe(true);
    expect(canNestDocumentFolder(folders[1]!, null)).toBe(true);
    expect(canNestDocumentFolder(folders[1]!, folders[3]!)).toBe(false);
    expect(canNestDocumentFolder(folders[1]!, folders[4]!)).toBe(false);
    expect(canNestDocumentFolder(folders[1]!, folders[6]!)).toBe(false);
    expect(canNestDocumentFolder(folders[1]!, folders[1]!)).toBe(false);
  });

  it('excludes the folder itself, descendants and incompatible destinations from move targets', () => {
    const candidates = getCompatibleDocumentFolderParents(folders, 'client-child');
    expect(candidates.map(item => item.id)).toEqual(['client-root']);
    expect(getCompatibleDocumentFolderParents(folders, 'client-root').map(item => item.id)).toEqual([]);
    expect(getCompatibleDocumentFolderParents(folders, 'missing')).toEqual([]);
  });

  it('shows root folders first and reveals descendants only when each parent is expanded', () => {
    expect([...getVisibleDocumentFolderIds(folders, [])]).toEqual(['client-root', 'other-client', 'matter-root', 'firm-root']);
    expect([...getVisibleDocumentFolderIds(folders, ['client-root'])]).toEqual(['client-root', 'client-child', 'other-client', 'matter-root', 'firm-root']);
    expect([...getVisibleDocumentFolderIds(folders, ['client-root', 'client-child'])]).toContain('client-grandchild');
  });

  it('indexes descendant folders once for selected-folder filtering', () => {
    const descendants = getDocumentFolderDescendantIds(folders, 'client-root');
    expect([...descendants].sort()).toEqual(['client-child', 'client-grandchild']);
    expect(getDocumentFolderDescendantIds(folders, 'matter-root').has('matter-child')).toBe(true);
  });

  it('counts documents in each folder and all of its descendant folders', () => {
    const counts = countDocumentsInFolderTrees(folders, [
      { folder_id: 'client-root' },
      { folder_id: 'client-child' },
      { folder_id: 'client-grandchild' },
      { folder_id: 'matter-child' },
      { folder_id: null },
      { folder_id: 'missing-folder' },
    ]);
    expect(counts.get('client-root')).toBe(3);
    expect(counts.get('client-child')).toBe(2);
    expect(counts.get('client-grandchild')).toBe(1);
    expect(counts.get('matter-root')).toBe(1);
    expect(counts.get('other-client')).toBe(0);
  });

  it('prevents moving a folder into itself, a descendant, or a malformed cycle', () => {
    expect(wouldCreateDocumentFolderCycle(folders, 'client-root', 'client-root')).toBe(true);
    expect(wouldCreateDocumentFolderCycle(folders, 'client-root', 'client-grandchild')).toBe(true);
    expect(wouldCreateDocumentFolderCycle(folders, 'client-grandchild', 'client-root')).toBe(false);
    expect(wouldCreateDocumentFolderCycle(folders, 'client-grandchild', null)).toBe(false);
    const cyclic = [folder('cycle-a', 'cycle-b'), folder('cycle-b', 'cycle-a')];
    expect(wouldCreateDocumentFolderCycle(cyclic, 'unrelated', 'cycle-a')).toBe(true);
  });

  it('returns root-to-current breadcrumbs and safely stops malformed cycles', () => {
    expect(getDocumentFolderBreadcrumbs(folders, 'client-grandchild').map(item => item.id)).toEqual([
      'client-root', 'client-child', 'client-grandchild',
    ]);
    const cyclic = [folder('cycle-a', 'cycle-b'), folder('cycle-b', 'cycle-a')];
    expect(getDocumentFolderBreadcrumbs(cyclic, 'cycle-a').map(item => item.id)).toEqual(['cycle-b', 'cycle-a']);
  });

  it('builds cached, cycle-safe folder paths for nested filing navigation', () => {
    const paths = buildDocumentFolderPathMap(folders);
    expect(paths.get('client-grandchild')).toBe('client-root / client-child / client-grandchild');
    expect(paths.get('matter-child')).toBe('matter-root / matter-child');
    const cyclic = [folder('cycle-a', 'cycle-b'), folder('cycle-b', 'cycle-a')];
    expect(buildDocumentFolderPathMap(cyclic).get('cycle-a')).toContain('cycle-a');
  });

  it('resolves deep folder visibility with cached ancestors', () => {
    const deep = Array.from({ length: 250 }, (_, index) => folder(
      'depth-' + index,
      index === 0 ? null : 'depth-' + (index - 1),
    ));
    const expanded = deep.slice(0, -1).map(item => item.id);
    const visible = getVisibleDocumentFolderIds(deep, expanded);
    expect(visible.size).toBe(deep.length);
    expect(getVisibleDocumentFolderIds(deep, []).size).toBe(1);
  });

  it('hides malformed cyclic branches rather than looping forever', () => {
    const cyclic = [folder('cycle-a', 'cycle-b'), folder('cycle-b', 'cycle-a'), folder('safe-root', null)];
    expect([...getVisibleDocumentFolderIds(cyclic, ['cycle-a', 'cycle-b'])]).toEqual(['safe-root']);
  });
});

describe('document integrity review feedback', () => {
  it('lets lawyers jump from document details directly to its filing folder', () => {
    const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');
    expect(workspace).toContain('document-detail-location-link');
    expect(workspace).toContain('selectPersistentFolder(selectedDoc.folder_id!)');
    expect(workspace).toContain("setClientFilter(target.client_id ?? 'all')");
    expect(workspace).toContain("setMatterFilter(target.matter_id ?? 'all')");
  });

  it('shows progress and allows retry when the full relationship review cannot load', () => {
    const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');
    expect(workspace).toContain('relationshipReviewLoading');
    expect(workspace).toContain('relationshipReviewError');
    expect(workspace).toContain('documents loaded so far');
    expect(workspace).toContain('Retry review');
    expect(workspace).toContain('The complete document register could not be loaded.');
    expect(workspace).toContain("const needsMatterRelationshipReview = quickView === 'missing-client' || quickView === 'orphaned-matter'");
    expect(workspace).toContain('if (includeMatters && !hasMatterIntegrityMetadata)');
    expect(workspace).toContain('loadAllRelationshipRecords(needsMatterRelationshipReview)');
    expect(workspace).toContain("const reviewKey = needsMatterRelationshipReview ? 'matter-relationships' : 'document-files'");
    expect(workspace).toContain('const documentIntegrityReviewComplete =');
    expect(workspace).toContain('const matterRelationshipReviewComplete =');
    expect(workspace).toContain("setRelationshipReviewRequestedFor('matter-relationships')");
    expect(workspace).not.toContain('setRelationshipReviewRequested(');
  });
});

describe('document folder move safeguards', () => {
  const server = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
  const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');
  const migration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216063213_add_document_folder_hierarchy.sql'), 'utf8');
  const folderGrantsMigration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261216120556_restore_document_folder_api_grants.sql'), 'utf8');

  it('validates folder destination on the server before attempting the move', () => {
    const handler = server.slice(server.indexOf('export const moveFirmDocumentFolder'), server.indexOf('export const deleteFirmDocumentFolder'));
    expect(handler).toContain("select('id,scope,client_id,matter_id')");
    expect(handler).toContain("if (data.parentId === data.folderId)");
    expect(handler).toContain('parent.data.scope !== folder.data.scope');
    expect(handler).toContain('parent.data.client_id !== folder.data.client_id');
    expect(handler).toContain('parent.data.matter_id !== folder.data.matter_id');
    expect(handler).toContain('wouldCreateDocumentFolderCycle(folderTree.data ?? [], data.folderId, data.parentId)');
    expect(handler).toContain("select('id,parent_id').eq('firm_id', data.firmId)");
    expect(handler).toContain('wouldCreateDocumentFolderCycle(folderTree.data ?? [], data.folderId, data.parentId)');
    expect(handler).toContain('This move would create a circular folder structure.');
  });

  it('grants authenticated folder CRUD while leaving membership and matter RLS in force', () => {
    expect(folderGrantsMigration).toContain('grant select, insert, update, delete on public.document_folders to authenticated');
    expect(folderGrantsMigration).toContain('permissive membership policies and restrictive matter ethical wall');
  });

  it('keeps the database trigger as the final authority for folder scope and cycles', () => {
    expect(migration).toContain('create or replace function public.enforce_document_folder_scope()');
    expect(migration).toContain('parent_folder.scope is distinct from new.scope');
    expect(migration).toContain('parent_folder.client_id is distinct from new.client_id');
    expect(migration).toContain('parent_folder.matter_id is distinct from new.matter_id');
    expect(migration).toContain('A folder cannot be nested inside itself or one of its descendants.');
  });

  it('reveals ancestor folders when opening a filing location and keeps moved folders selected', () => {
    const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');
    expect(workspace).toContain("getDocumentFolderBreadcrumbs(documentFolders, folderId).slice(0, -1)");
    expect(workspace).toContain('setExpandedPersistentFolderIds(current => [...new Set([...current, ...ancestorIds])])');
    expect(workspace).toContain('selectPersistentFolder(updated.id)');
    expect(workspace).toContain('setExpandedPersistentFolderIds(current => current.includes(selectedFolderId)');
  });

  it('preselects the current filing context when preparing a document upload', () => {
    const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');
    expect(workspace).toContain("const destinationScope = activeFolder?.scope ?? (matterFilter !== 'all' ? 'matter'");
    expect(workspace).toContain('setUploadFolderId(activeFolder?.id ?? \'\')');
    expect(workspace).toContain('setUploadClient(destinationClientId)');
    expect(workspace).toContain('setUploadMatter(destinationMatterId)');
  });

  it('translates sibling-name uniqueness conflicts into a useful filing message', () => {
    const server = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
    expect(server).toContain("if (error?.code === '23505') throw new Error('A folder with this name already exists at this level.");
    const create = server.slice(server.indexOf('export const createFirmDocumentFolder'), server.indexOf('export const moveFirmDocumentFolder'));
    const move = server.slice(server.indexOf('export const moveFirmDocumentFolder'), server.indexOf('export const deleteFirmDocumentFolder'));
    const rename = server.slice(server.indexOf('export const renameFirmDocumentFolder'), server.indexOf('export const getFirmDocumentVersions'));
    expect(create).toContain('failDocumentFolderWrite(result.error)');
    expect(move).toContain('failDocumentFolderWrite(result.error)');
    expect(rename).toContain('failDocumentFolderWrite(result.error)');
  });

  it('creates subfolders using the selected parent folder destination rather than unrelated page filters', () => {
    const workspace = readFileSync(resolve(process.cwd(), 'src/components/legalos/documents-workspace.tsx'), 'utf8');
    const server = readFileSync(resolve(process.cwd(), 'src/lib/legalos/firm.functions.ts'), 'utf8');
    expect(workspace).toContain("const parent = documentFolders.find(item => item.id === selectedFolderId)");
    expect(workspace).toContain("const scope = parent?.scope ??");
    expect(workspace).toContain("const clientId = parent?.client_id ??");
    const handler = server.slice(server.indexOf('export const createFirmDocumentFolder'), server.indexOf('export const moveFirmDocumentFolder'));
    expect(handler).toContain("select('id,scope,client_id,matter_id')");
    expect(handler).toContain('parent.data.scope !== data.scope');
    expect(handler).toContain('parent.data.client_id !== (clientId || null)');
    expect(handler).toContain('parent.data.matter_id !==');
    expect(handler).toContain("wouldCreateDocumentFolderCycle(folderTree.data ?? [], '__new_document_folder__', data.parentId)");
    expect(handler).toContain('Repair the folder hierarchy before creating a subfolder here.');
  });

  it('offers only compatible, non-descendant folders in the move selector', () => {
    expect(workspace).toContain('compatibleFolderParents(item.id).map');
    expect(workspace).toContain('getVisibleDocumentFolderIds(availableFolders, expandedPersistentFolderIds)');
    expect(workspace).toContain('expandedPersistentFolderIds.includes(item.id)');
    expect(workspace).toContain('Expand all');
    expect(workspace).toContain('Collapse all');
    expect(workspace).toContain('legalos:document-folder-tree:v1:');
    expect(workspace).toContain('documentLibraryPreferencesQuery.isSuccess');
    expect(workspace).toContain('documentPreferencesLoadedFirmId === firmId');
    expect(workspace).toContain('availableFolderParentIds');
    expect(workspace).toContain('doc.folder_id === selectedFolderId || selectedFolderDescendantIds.has');
    expect(workspace).toContain('documents-folder-breadcrumbs');
    expect(workspace).toContain('role="navigation" aria-label="Folder path"');
    expect(workspace).not.toContain('<nav className="documents-folder-breadcrumbs"');
    expect(workspace).toContain('selectPersistentFolder(crumb.id)');
    expect(workspace).toContain('useMemo(() => getVisibleDocumentFolderIds(availableFolders, expandedPersistentFolderIds)');
    expect(workspace).toContain('useMemo(() => availableFolders.filter(item => visiblePersistentFolderIds.has(item.id))');
  });
});
