/* eslint-disable no-control-regex -- These patterns intentionally detect control characters in untrusted CSV cells. */

export type DocumentQuickView = 'all' | 'review' | 'final' | 'archived' | 'uncategorised' | 'no-matter' | 'needs-filing' | 'unfiled' | 'missing-client' | 'orphaned-matter' | 'no-file';
export type DocumentFolderDestination = {
  id: string;
  parent_id: string | null;
  scope: string;
  client_id: string | null;
  matter_id: string | null;
};

export function wouldCreateDocumentFolderCycle<T extends Pick<DocumentFolderDestination, 'id' | 'parent_id'>>(
  folders: T[],
  folderId: string,
  proposedParentId: string | null,
): boolean {
  if (!proposedParentId) return false;
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const visited = new Set<string>();
  let currentId: string | null = proposedParentId;
  while (currentId) {
    if (currentId === folderId || visited.has(currentId)) return true;
    visited.add(currentId);
    currentId = byId.get(currentId)?.parent_id ?? null;
  }
  return false;
}

export function canNestDocumentFolder(folder: DocumentFolderDestination, parent: DocumentFolderDestination | null): boolean {
  return !parent || (
    folder.id !== parent.id &&
    folder.scope === parent.scope &&
    folder.client_id === parent.client_id &&
    folder.matter_id === parent.matter_id
  );
}

export function getCompatibleDocumentFolderParents<T extends DocumentFolderDestination>(
  folders: T[],
  folderId: string,
): T[] {
  const folder = folders.find(item => item.id === folderId);
  if (!folder) return [];
  const childrenByParent = new Map<string, string[]>();
  for (const item of folders) {
    if (!item.parent_id) continue;
    const children = childrenByParent.get(item.parent_id) ?? [];
    children.push(item.id);
    childrenByParent.set(item.parent_id, children);
  }
  const descendants = new Set<string>();
  const queue = [...(childrenByParent.get(folderId) ?? [])];
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index]!;
    if (descendants.has(id)) continue;
    descendants.add(id);
    queue.push(...(childrenByParent.get(id) ?? []));
  }
  return folders.filter(candidate =>
    candidate.id !== folderId &&
    !descendants.has(candidate.id) &&
    canNestDocumentFolder(folder, candidate),
  );
}

export function getDocumentFolderBreadcrumbs<T extends DocumentFolderDestination>(folders: T[], folderId: string): T[] {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const chain: T[] = [];
  const visited = new Set<string>();
  let current = byId.get(folderId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.push(current);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return chain.reverse();
}

export function buildDocumentFolderPathMap<T extends DocumentFolderDestination & { name: string }>(folders: T[]): Map<string, string> {
  const byId = new Map(folders.map(item => [item.id, item]));
  const paths = new Map<string, string>();
  const resolvePath = (id: string): string => {
    const cached = paths.get(id);
    if (cached !== undefined) return cached;
    const chain: T[] = [];
    const visited = new Set<string>();
    let current = byId.get(id);
    while (current && !paths.has(current.id) && !visited.has(current.id)) {
      visited.add(current.id);
      chain.push(current);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
    let parentPath = current ? paths.get(current.id) ?? '' : '';
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      const item = chain[index]!;
      parentPath = parentPath ? parentPath + ' / ' + item.name : item.name;
      paths.set(item.id, parentPath);
    }
    return paths.get(id) ?? '';
  };
  for (const item of folders) resolvePath(item.id);
  return paths;
}

export function getDocumentFolderDescendantIds<T extends DocumentFolderDestination>(folders: T[], rootFolderId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parent_id) continue;
    const children = childrenByParent.get(folder.parent_id) ?? [];
    children.push(folder.id);
    childrenByParent.set(folder.parent_id, children);
  }
  const descendants = new Set<string>();
  const queue = [rootFolderId];
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index]!;
    if (descendants.has(id)) continue;
    descendants.add(id);
    queue.push(...(childrenByParent.get(id) ?? []));
  }
  descendants.delete(rootFolderId);
  return descendants;
}

export function countDocumentsInFolderTrees<T extends DocumentFolderDestination>(
  folders: T[],
  documents: Array<{ folder_id: string | null; count?: number }>,
): Map<string, number> {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const counts = new Map(folders.map(folder => [folder.id, 0]));
  for (const document of documents) {
    if (!document.folder_id) continue;
    const visited = new Set<string>();
    let current = byId.get(document.folder_id);
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      counts.set(current.id, (counts.get(current.id) ?? 0) + (document.count ?? 1));
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
  }
  return counts;
}

export function getVisibleDocumentFolderIds<T extends DocumentFolderDestination>(
  folders: T[],
  expandedFolderIds: string[],
): Set<string> {
  const byId = new Map(folders.map(item => [item.id, item]));
  const expanded = new Set(expandedFolderIds);
  const visibility = new Map<string, boolean>();
  const isVisible = (id: string): boolean => {
    const cached = visibility.get(id);
    if (cached !== undefined) return cached;
    const chain: T[] = [];
    const visited = new Set<string>();
    let current = byId.get(id);
    let cycleDetected = false;
    while (current && !visibility.has(current.id) && !visited.has(current.id)) {
      visited.add(current.id);
      chain.push(current);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
      if (current && visited.has(current.id)) cycleDetected = true;
    }
    let parentVisible = cycleDetected ? false : current ? visibility.get(current.id) ?? false : true;
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      const item = chain[index]!;
      if (item.parent_id && byId.has(item.parent_id)) {
        parentVisible = parentVisible && expanded.has(item.parent_id);
      }
      visibility.set(item.id, parentVisible);
    }
    return visibility.get(id) ?? false;
  };
  const visible = new Set<string>();
  for (const folder of folders) if (isVisible(folder.id)) visible.add(folder.id);
  return visible;
}


type DocumentStatusRecord = { status: string; matter_id?: string | null; matter_client_id?: string | null; matter_exists?: boolean | undefined; folder_id?: string | null; current_version_id?: string | null };

export function matchesDocumentQuickView(status: string, view: DocumentQuickView, category?: string | null, matterId?: string | null, matterClientId?: string | null, matterExists?: boolean, folderId?: string | null, currentVersionId?: string | null): boolean {
  const normalized = status.trim().toLowerCase();
  if (view === 'all') return true;
  if (view === 'uncategorised') return !category?.trim();
  if (view === 'no-matter') return !matterId?.trim();
  if (view === 'needs-filing') return !matterId?.trim() || !category?.trim();
  if (view === 'unfiled') return folderId === null || folderId === '';
  if (view === 'no-file') return !currentVersionId;
  if (view === 'orphaned-matter') return !!matterId?.trim() && matterExists === false;
  if (view === 'missing-client') return !!matterId?.trim() && matterExists !== false && matterClientId !== undefined && !matterClientId?.trim();
  if (view === 'review') return normalized === 'draft' || normalized === 'received';
  return normalized === view;
}

export function getDocumentQuickViewCounts<T extends DocumentStatusRecord & { category?: string | null }>(documents: T[]) {
  return documents.reduce(
    (counts, document) => {
      counts.all += 1;
      if (matchesDocumentQuickView(document.status, 'review')) counts.review += 1;
      if (matchesDocumentQuickView(document.status, 'final')) counts.final += 1;
      if (matchesDocumentQuickView(document.status, 'archived')) counts.archived += 1;
      if (matchesDocumentQuickView(document.status, 'uncategorised', document.category)) counts.uncategorised += 1;
      if (matchesDocumentQuickView(document.status, 'no-matter', document.category, document.matter_id)) counts.noMatter += 1;
      if (matchesDocumentQuickView(document.status, 'needs-filing', document.category, document.matter_id)) counts.needsFiling += 1;
      if (Object.prototype.hasOwnProperty.call(document, 'folder_id') && matchesDocumentQuickView(document.status, 'unfiled', document.category, document.matter_id, undefined, undefined, document.folder_id)) counts.unfiled += 1;
      if (Object.prototype.hasOwnProperty.call(document, 'current_version_id') && matchesDocumentQuickView(document.status, 'no-file', document.category, document.matter_id, undefined, undefined, undefined, document.current_version_id)) counts.noFile += 1;
      if (Object.prototype.hasOwnProperty.call(document, 'matter_client_id') && matchesDocumentQuickView(document.status, 'missing-client', document.category, document.matter_id, document.matter_client_id, document.matter_exists)) counts.missingClient += 1;
      if (Object.prototype.hasOwnProperty.call(document, 'matter_exists') && matchesDocumentQuickView(document.status, 'orphaned-matter', document.category, document.matter_id, document.matter_client_id, document.matter_exists)) counts.orphanedMatter += 1;
      return counts;
    },
    { all: 0, review: 0, final: 0, archived: 0, uncategorised: 0, noMatter: 0, needsFiling: 0, unfiled: 0, noFile: 0, missingClient: 0, orphanedMatter: 0 },
  );
}

export function uniqueDocumentCategories(categories: string[], standardFolders: string[]): string[] {
  const standard = new Set(standardFolders.map(folder => folder.trim().toLowerCase()));
  return [...new Set(
    categories
      .map(category => category.trim().replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()))
      .filter(category => category.length > 0 && !standard.has(category.toLowerCase())),
  )].sort((a, b) => a.localeCompare(b));
}

type DocumentCsvRow = {
  name: string;
  description?: string;
  tags?: string;
  folder: string;
  category: string;
  status: string;
  client: string;
  matter: string;
  matterReference: string;
  fileSize?: string;
  createdAt: string;
  id: string;
};

function csvCell(value: string): string {
  const safeValue = /^[\u0000-\u0020]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

type DocumentFilingManifestRow = {
  fileName: string;
  fileSize: number;
  lastModified: string;
  filingScope: string;
  folder: string;
  client: string;
  matter: string;
  category: string;
  status: string;
  description: string;
  tags: string;
};

export function buildDocumentFilingManifestCsv(rows: DocumentFilingManifestRow[]): string {
  const headers = ['File name', 'File size (bytes)', 'Last modified', 'Filing scope', 'Folder', 'Client', 'Matter', 'Category', 'Status', 'Description', 'Tags'];
  const lines = rows.map(row => [
    row.fileName,
    String(row.fileSize),
    row.lastModified,
    row.filingScope,
    row.folder,
    row.client,
    row.matter,
    row.category,
    row.status,
    row.description ?? '',
    row.tags ?? '',
  ]);
  return [headers, ...lines].map(line => line.map(value => csvCell(value ?? '')).join(',')).join('\r\n');
}

export function buildDocumentCsv(rows: DocumentCsvRow[]): string {
  const headers = ['Document', 'Description', 'Tags', 'Folder', 'Category', 'Status', 'Client', 'Matter', 'Matter reference', 'File size (bytes)', 'Date added', 'Record ID'];
  const lines = rows.map(row => [
    row.name,
    row.description,
    row.tags,
    row.folder,
    row.category,
    row.status,
    row.client,
    row.matter,
    row.matterReference,
    row.fileSize,
    row.createdAt,
    row.id,
  ]);
  return [headers, ...lines].map(line => line.map(value => csvCell(value ?? '')).join(',')).join('\r\n');
}


export function compareDocumentDates(a: string, b: string, direction: 'asc' | 'desc' = 'desc'): number {
  const aTime = Date.parse(a);
  const bTime = Date.parse(b);
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);
  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;
  return direction === 'asc' ? aTime - bTime : bTime - aTime;
}

export function formatDocumentDate(value: string, includeTime = false): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date unavailable';
  return date.toLocaleString('en-AU', includeTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' });
}


export function paginateItems<T>(items: T[], requestedPage: number, pageSize: number) {
  const requestedPageSize = Number.isFinite(pageSize) ? Math.floor(pageSize) : 25;
  const safePageSize = requestedPageSize > 0 ? requestedPageSize : 25;
  const pageCount = Math.max(1, Math.ceil(items.length / safePageSize));
  const page = Math.min(pageCount, Math.max(1, Math.floor(requestedPage) || 1));
  const start = (page - 1) * safePageSize;
  return {
    items: items.slice(start, start + safePageSize),
    page,
    pageCount,
    start: items.length ? start + 1 : 0,
    end: Math.min(start + safePageSize, items.length),
  };
}

type DocumentDuplicateCandidate = { name: string; category?: string | null; client_id?: string | null; matter_id: string | null };
type ExistingDocumentRecord = DocumentDuplicateCandidate & { id: string };

export function findPotentialDocumentDuplicates<T extends ExistingDocumentRecord>(
  documents: T[],
  candidate: DocumentDuplicateCandidate,
): T[] {
  const normalise = (value: string | null | undefined) =>
    (value ?? '').trim().replaceAll('_', ' ').replace(/\s+/g, ' ').toLocaleLowerCase();
  const name = normalise(candidate.name);
  if (!name) return [];
  const category = normalise(candidate.category);
  return documents.filter(document =>
    normalise(document.name) === name &&
    document.matter_id === candidate.matter_id &&
    (candidate.matter_id
      ? document.client_id === candidate.client_id || candidate.client_id === undefined
      : (document.client_id ?? null) === (candidate.client_id ?? null)) &&
    normalise(document.category) === category,
  );
}


export type DocumentDateRange = 'all' | '7' | '30' | '90';

export function matchesDocumentDateRange(value: string, range: DocumentDateRange, now = Date.now()): boolean {
  if (range === 'all') return true;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return false;
  const age = now - timestamp;
  const days = Number(range);
  return age >= 0 && age <= days * 24 * 60 * 60 * 1000;
}


export function formatDocumentFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** unitIndex);
  return `${value.toFixed(unitIndex === 0 ? 0 : 2)} ${units[unitIndex]}`;
}

export function getDocumentFileExtension(filename: string): string {
  const cleanName = filename.trim();
  const dot = cleanName.lastIndexOf('.');
  if (dot <= 0 || dot === cleanName.length - 1) return 'Unknown file type';
  return cleanName.slice(dot + 1).toLocaleUpperCase();
}


export function countDocumentQueueValues(values: string[]): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const rawValue of values) {
    const value = rawValue.trim() || 'Unspecified';
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value));
}

export function getNextDocumentOffset(offset: number, pageSize: number, total: number): number | null {
  if (!Number.isInteger(offset) || !Number.isInteger(pageSize) || !Number.isInteger(total)) return null;
  if (offset < 0 || pageSize < 1 || total < 0) return null;
  const nextOffset = offset + pageSize;
  return nextOffset < total ? nextOffset : null;
}


/** Reports partial batch progress while keeping failed and pending files available for retry. */
export function formatDocumentUploadFailure(fileName: string, uploadedCount: number, totalCount: number, reason: string): string {
  const safeTotal = Math.max(0, Math.floor(totalCount));
  const safeUploaded = Math.max(0, Math.min(Math.floor(uploadedCount), safeTotal));
  const progress = safeUploaded > 0
    ? `${safeUploaded} of ${safeTotal} files uploaded successfully. `
    : 'No files in this batch were uploaded successfully. ';
  return `${progress}${fileName} failed: ${reason} The failed file and any remaining files are still in the filing queue; review the error and retry them.`;
}


/** Parses a comma-separated tag field into a stable, bounded list. */
export function parseDocumentTags(value: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of value.split(',')) {
    const tag = part.trim().replace(/\s+/g, ' ');
    const key = tag.toLocaleLowerCase();
    if (!tag || tag.length > 40 || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === 20) break;
  }
  return tags;
}
