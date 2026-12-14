import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Archive, ArrowDownUp, BriefcaseBusiness, Download, FileText, Folder, FolderOpen, HardDrive, History, Search, ShieldCheck, Tag, UploadCloud, UserRound, Plus, X, Eye, Filter, ChevronDown, LayoutGrid, List } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { PageHeading } from '@/components/legalos/primitives';
import { useFirm } from '@/components/legalos/firm-context';
import { FirmOnboarding } from '@/components/legalos/firm-settings';
import { useGlobalSearchRequest } from '@/components/legalos/global-search-context';
import { getFirmDocumentPage, getFirmRecords, updateFirmDocument } from '@/lib/legalos/firm.functions';
import { buildDocumentCsv, compareDocumentDates, countDocumentQueueValues, findPotentialDocumentDuplicates, formatDocumentDate, getDocumentQuickViewCounts, matchesDocumentQuickView, paginateItems, uniqueDocumentCategories, matchesDocumentDateRange, formatDocumentFileSize, getDocumentFileExtension, type DocumentDateRange, type DocumentQuickView } from '@/lib/legalos/document-utils';

type Doc = { id: string; name: string; category: string | null; status: string; matter_id: string | null; created_at: string };
type Client = { id: string; name: string; status: string };
type Matter = { id: string; client_id: string | null; title: string; reference: string | null };
const folders = ['Client documents', 'Correspondence', 'Court documents', 'Drafts', 'Evidence', 'Financial', 'Identification', 'Other'];
const pretty = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const fileQueueKey = (file: File) => `${file.name}|${file.size}|${file.lastModified}`;

export function DocumentsWorkspace() {
  const { firm } = useFirm();
  const { request: searchRequest, clearRequest: clearSearchRequest } = useGlobalSearchRequest();
  const firmId = firm?.id ?? '';
  const get = useServerFn(getFirmRecords);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('All documents');
  const [clientFilter, setClientFilter] = useState('all');
  const [matterFilter, setMatterFilter] = useState('all');
  const [expandedFolderGroups, setExpandedFolderGroups] = useState<string[]>(['Client work', 'Legal work', 'Administration']);
  const [clientSearch, setClientSearch] = useState('');
  const [matterSearch, setMatterSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState('all');
  const [uploadClientSearch, setUploadClientSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [quickView, setQuickView] = useState<DocumentQuickView>('all');
  const [filingScope, setFilingScope] = useState<'all' | 'general' | 'client' | 'matter'>('all');
  const [dateRange, setDateRange] = useState<DocumentDateRange>('all');
  const [documentPage, setDocumentPage] = useState(1);
  const [documentPageSize, setDocumentPageSize] = useState(25);
  const [documentViewMode, setDocumentViewMode] = useState<'list' | 'grid'>('list');
  const [showUpload, setShowUpload] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileCategories, setFileCategories] = useState<Record<string, string>>({});
  const [fileStatuses, setFileStatuses] = useState<Record<string, string>>({});
  const [isDropActive, setIsDropActive] = useState(false);
  const [uploadScope, setUploadScope] = useState<'general' | 'client' | 'matter'>('general');
  const [uploadFolder, setUploadFolder] = useState('Other');
  const [uploadClient, setUploadClient] = useState('');
  const [uploadMatter, setUploadMatter] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadTags, setUploadTags] = useState('');
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [newFolder, setNewFolder] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<Doc | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState('__unchanged__');
  const [bulkStatus, setBulkStatus] = useState('__unchanged__');
  const [bulkMatter, setBulkMatter] = useState('__unchanged__');
  const [editingDocument, setEditingDocument] = useState(false);
  const [editDocumentName, setEditDocumentName] = useState('');
  const [editDocumentCategory, setEditDocumentCategory] = useState('');
  const [editDocumentStatus, setEditDocumentStatus] = useState('draft');
  const [editDocumentMatter, setEditDocumentMatter] = useState('');
  const queryClient = useQueryClient();
  const updateDocument = useServerFn(updateFirmDocument);
  const updateDocumentMutation = useMutation({
    mutationFn: () => updateDocument({ data: { firmId, documentId: selectedDoc?.id ?? '', name: editDocumentName, category: editDocumentCategory, status: editDocumentStatus, matterId: editDocumentMatter } }),
    onSuccess: async (updated) => {
      setSelectedDoc(updated as Doc);
      setEditingDocument(false);
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
    },
  });
  const getDocumentPage = useServerFn(getFirmDocumentPage);
  const docsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'documents-library'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getDocumentPage({ data: { firmId, offset: pageParam, limit: 100 } }),
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
    enabled: !!firmId,
  });
  const clientsQuery = useInfiniteQuery({ queryKey: ['firm', firmId, 'documents-clients'], initialPageParam: 0, queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'clients', offset: pageParam, limit: 100 } }), getNextPageParam: (lastPage, pages) => lastPage.length === 100 ? pages.length * 100 : undefined, enabled: !!firmId });
  const mattersQuery = useInfiniteQuery({ queryKey: ['firm', firmId, 'documents-matters'], initialPageParam: 0, queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'matters', offset: pageParam, limit: 100 } }), getNextPageParam: (lastPage, pages) => lastPage.length === 100 ? pages.length * 100 : undefined, enabled: !!firmId });
  const docs = (docsQuery.data?.pages.flatMap(page => page.records) ?? []) as Doc[];
  const bulkUpdateMutation = useMutation({
    mutationFn: async () => {
      const selected = docs.filter(document => selectedDocumentIds.includes(document.id));
      if (!selected.length) throw new Error('Select at least one document record.');
      const outcomes: PromiseSettledResult<unknown>[] = [];
      for (let index = 0; index < selected.length; index += 5) {
        const batch = selected.slice(index, index + 5);
        outcomes.push(...await Promise.allSettled(batch.map(document => updateDocument({ data: {
          firmId,
          documentId: document.id,
          name: document.name,
          category: bulkCategory === '__unchanged__' ? document.category ?? '' : bulkCategory,
          status: bulkStatus === '__unchanged__' ? document.status : bulkStatus,
          matterId: bulkMatter === '__unchanged__' ? document.matter_id ?? '' : bulkMatter,
        } }))));
      }
      return {
        succeededIds: outcomes.flatMap((outcome, index) => { const document = selected[index]; return outcome.status === 'fulfilled' && document ? [document.id] : []; }),
        failedCount: outcomes.filter(outcome => outcome.status === 'rejected').length,
      };
    },
    onSuccess: async result => {
      setSelectedDocumentIds(ids => ids.filter(id => !result.succeededIds.includes(id)));
      if (!result.failedCount) { setBulkCategory('__unchanged__'); setBulkStatus('__unchanged__'); setBulkMatter('__unchanged__'); }
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
      if (result.failedCount) toast.warning(`${result.succeededIds.length} updated; ${result.failedCount} could not be updated.`);
      else toast.success(`${result.succeededIds.length} document records updated.`);
    },
    onError: error => toast.error(error.message),
  });
  const totalDocuments = docsQuery.data?.pages[0]?.total ?? 0;
  const clients = (clientsQuery.data?.pages.flatMap(page => page) ?? []) as Client[];
  const matters = (mattersQuery.data?.pages.flatMap(page => page) ?? []) as Matter[];
  useEffect(() => {
    if (!searchRequest || searchRequest.destination !== 'documents' || docsQuery.isPending) return;
    const match = docs.find(document => document.id === searchRequest.id);
    if (match) {
      setFolder('All documents');
      setQuickView('all');
      setSearch('');
      setSelectedDocumentIds([]);
      setSelectedDoc(match);
      clearSearchRequest();
      return;
    }
    if (docsQuery.hasNextPage && !docsQuery.isFetchingNextPage) void docsQuery.fetchNextPage();
    else if (!docsQuery.hasNextPage) {
      setSearch(searchRequest.title);
      clearSearchRequest();
    }
  }, [searchRequest?.id, searchRequest?.destination, searchRequest?.title, docsQuery.isPending, docsQuery.hasNextPage, docsQuery.isFetchingNextPage, docs, docsQuery.fetchNextPage, clearSearchRequest]);
  const categories = [...new Set(docs.map(doc => doc.category?.trim()).filter((value): value is string => !!value))].sort();
  const categoryFolders = uniqueDocumentCategories(categories, folders);
  const allFolders = [...new Set([...folders, ...categoryFolders, ...customFolders])];
  const folderGroups = [{ name: 'Client work', items: ['Client documents', 'Correspondence'] }, { name: 'Legal work', items: ['Court documents', 'Drafts', 'Evidence'] }, { name: 'Administration', items: ['Financial', 'Identification', 'Other'] }, ...(categoryFolders.length ? [{ name: 'Other categories', items: categoryFolders }] : []), ...(customFolders.length ? [{ name: 'Custom folders', items: customFolders }] : [])];
  const getMatter = (id: string | null) => matters.find(item => item.id === id);
  const getClient = (doc: Doc) => { const matter = getMatter(doc.matter_id); return clients.find(item => item.id === matter?.client_id); };
  const getFolder = (doc: Doc) => doc.category?.trim() ? pretty(doc.category.trim()) : 'Other';
  const statuses = [...new Set(docs.map(doc => doc.status).filter(Boolean))].sort();
  const visibleMatters = clientFilter !== 'all' && clientFilter !== 'unassigned'
    ? matters.filter(matter => matter.client_id === clientFilter)
    : matters;
  const sidebarClients = clients.filter(client => (clientStatusFilter === 'all' || client.status === clientStatusFilter) && client.name.toLowerCase().includes(clientSearch.trim().toLowerCase()));
  const sidebarMatters = matters.filter(matter => [matter.title, matter.reference ?? '', clients.find(client => client.id === matter.client_id)?.name ?? ''].join(' ').toLowerCase().includes(matterSearch.trim().toLowerCase()));
  const uploadClients = clients.filter(client => client.name.toLowerCase().includes(uploadClientSearch.trim().toLowerCase()));
  const relationshipReviewComplete = !mattersQuery.isPending && !docsQuery.isPending && !mattersQuery.hasNextPage && !docsQuery.hasNextPage && !mattersQuery.isError && !docsQuery.isError;
  const visible = useMemo(() => {
    const filtered = docs.filter(doc => {
      const client = getClient(doc);
      const matter = getMatter(doc.matter_id);
      const matchesSearch = [doc.name, doc.category ?? '', doc.status, client?.name ?? '', matter?.title ?? '', matter?.reference ?? '', doc.id].join(' ').toLowerCase().includes(search.trim().toLowerCase());
      const matchesFolder = folder === 'All documents' || getFolder(doc).toLowerCase() === folder.toLowerCase();
      const matchesClient = clientFilter === 'all' || (clientFilter === 'unassigned' ? !doc.matter_id : client?.id === clientFilter);
      const matchesMatter = matterFilter === 'all' || doc.matter_id === matterFilter;
      const matchesStatus = statusFilter === 'all' || doc.status === statusFilter;
      const matchesCategory = categoryFilter === 'all' || doc.category === categoryFilter;
      const matterClientId = relationshipReviewComplete ? matter?.client_id ?? null : '__pending__';
      const matterExists = relationshipReviewComplete ? !!matter : undefined;
      const matchesQuickView = matchesDocumentQuickView(doc.status, quickView, doc.category, doc.matter_id, matterClientId, matterExists);
      const matchesDate = matchesDocumentDateRange(doc.created_at, dateRange);
      const matchesScope = filingScope === 'all' || (filingScope === 'general' ? !doc.matter_id : filingScope === 'matter' ? !!doc.matter_id : !!client);
      return matchesSearch && matchesFolder && matchesClient && matchesMatter && matchesStatus && matchesCategory && matchesQuickView && matchesDate && matchesScope;
    });
    return filtered.sort((a, b) => {
      if (sortBy === 'oldest') return compareDocumentDates(a.created_at, b.created_at, 'asc');
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'client') return (getClient(a)?.name ?? 'General filing').localeCompare(getClient(b)?.name ?? 'General filing') || a.name.localeCompare(b.name);
      return compareDocumentDates(a.created_at, b.created_at, 'desc');
    });
  }, [docs, clients, matters, relationshipReviewComplete, search, folder, clientFilter, matterFilter, statusFilter, categoryFilter, sortBy, quickView, dateRange, filingScope]);
  const page = paginateItems(visible, documentPage, documentPageSize);
  const pageDocumentIds = page.items.map(document => document.id);
  const allPageSelected = pageDocumentIds.length > 0 && pageDocumentIds.every(id => selectedDocumentIds.includes(id));
  const togglePageSelection = (checked: boolean) => setSelectedDocumentIds(current => checked ? [...new Set([...current, ...pageDocumentIds])] : current.filter(id => !pageDocumentIds.includes(id)));
  const toggleDocumentSelection = (id: string, checked: boolean) => setSelectedDocumentIds(current => checked ? [...new Set([...current, id])] : current.filter(item => item !== id));
  const duplicateFiles = selectedFiles.flatMap(file => {
    if (uploadScope === 'client' || (uploadScope === 'matter' && !uploadMatter)) return [];
    const matches = findPotentialDocumentDuplicates(docs, {
      name: file.name,
      category: fileCategories[fileQueueKey(file)] ?? uploadFolder,
      matter_id: uploadScope === 'matter' ? uploadMatter : null,
    });
    return matches.length ? [{ file, matches }] : [];
  });
  const linkedCount = docs.filter(doc => !!getClient(doc)).length;
  const quickViewCounts = getDocumentQuickViewCounts(docs.map(doc => {
    const matter = getMatter(doc.matter_id);
    return { ...doc, matter_client_id: relationshipReviewComplete ? matter?.client_id ?? null : '__pending__', matter_exists: relationshipReviewComplete ? !!matter : undefined };
  }));
  useEffect(() => { setDocumentPage(1); setSelectedDocumentIds([]); setBulkCategory('__unchanged__'); setBulkStatus('__unchanged__'); setBulkMatter('__unchanged__'); }, [search, folder, clientFilter, matterFilter, statusFilter, categoryFilter, sortBy, quickView, dateRange, filingScope, documentPageSize]);
  if (!firm) return <FirmOnboarding />;
  const busy = docsQuery.isPending || clientsQuery.isPending || mattersQuery.isPending;
  const addFolder = () => {
    const value = newFolder.trim();
    if (value && !allFolders.some(item => item.toLowerCase() === value.toLowerCase())) setCustomFolders(items => [...items, value]);
    setNewFolder('');
  };
  const clearFilters = () => { setSearch(''); setFolder('All documents'); setClientFilter('all'); setMatterFilter('all'); setStatusFilter('all'); setCategoryFilter('all'); setQuickView('all'); setDateRange('all'); setFilingScope('all'); };
  const loadAllRelationshipRecords = async () => {
    let hasMoreMatters = mattersQuery.hasNextPage;
    if (mattersQuery.isError) {
      const refreshed = await mattersQuery.refetch();
      if (refreshed.isError) return;
      const lastPage = refreshed.data?.pages[refreshed.data.pages.length - 1];
      hasMoreMatters = !!lastPage && lastPage.length === 100;
    }
    if (hasMoreMatters) {
      let result = await mattersQuery.fetchNextPage();
      while (result.hasNextPage && !result.isError) result = await mattersQuery.fetchNextPage();
      if (result.isError) return;
    }
    let hasMoreDocuments = docsQuery.hasNextPage;
    if (docsQuery.isError) {
      const refreshed = await docsQuery.refetch();
      if (refreshed.isError) return;
      const lastPage = refreshed.data?.pages[refreshed.data.pages.length - 1];
      hasMoreDocuments = !!lastPage?.nextOffset;
    }
    if (hasMoreDocuments) {
      let result = await docsQuery.fetchNextPage();
      while (result.hasNextPage && !result.isError) result = await docsQuery.fetchNextPage();
    }
  };
  const openUpload = () => { setSelectedFiles([]); setFileCategories({}); setFileStatuses({}); setIsDropActive(false); setUploadScope('general'); setUploadFolder('Other'); setUploadClient(''); setUploadMatter(''); setUploadDescription(''); setUploadTags(''); setUploadClientSearch(''); setShowUpload(true); };
  const addFilesToQueue = (files: FileList | File[]) => {
    const seen = new Set(selectedFiles.map(fileQueueKey));
    const additions = Array.from(files).filter(file => {
      const key = fileQueueKey(file);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!additions.length) return;
    setSelectedFiles(current => [...current, ...additions.filter(file => !current.some(existing => fileQueueKey(existing) === fileQueueKey(file)))]);
    setFileCategories(current => ({ ...current, ...Object.fromEntries(additions.map(file => [fileQueueKey(file), current[fileQueueKey(file)] ?? uploadFolder])) }));
    setFileStatuses(current => ({ ...current, ...Object.fromEntries(additions.map(file => [fileQueueKey(file), current[fileQueueKey(file)] ?? 'received'])) }));
  };
  const queueTotalBytes = selectedFiles.reduce((total, file) => total + file.size, 0);
  const queueCategorySummary = countDocumentQueueValues(selectedFiles.map(file => fileCategories[fileQueueKey(file)] ?? uploadFolder));
  const queueStatusSummary = countDocumentQueueValues(selectedFiles.map(file => fileStatuses[fileQueueKey(file)] ?? 'received'));
  const selectedMatter = selectedDoc ? getMatter(selectedDoc.matter_id) : undefined;
  const selectedClient = selectedDoc ? getClient(selectedDoc) : undefined;
  const selectedUploadClient = clients.find(client => client.id === uploadClient);
  const exportDocuments = () => {
    const csv = buildDocumentCsv(visible.map(doc => {
      const matter = getMatter(doc.matter_id);
      const client = getClient(doc);
      return {
        name: doc.name,
        category: getFolder(doc),
        status: pretty(doc.status),
        client: client?.name ?? '',
        matter: matter?.title ?? '',
        matterReference: matter?.reference ?? '',
        createdAt: doc.created_at,
        id: doc.id,
      };
    }));
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'legalos-documents-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };
  useEffect(() => {
    if (!showUpload && !selectedDoc) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowUpload(false);
        setSelectedDoc(null);
        setEditingDocument(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showUpload, selectedDoc]);
  return <div className="documents-centre">
    <PageHeading title="Document centre" subtitle="Review and organise document records across clients and matters. Secure file storage is not connected.">
      <Button size="sm" onClick={openUpload}><UploadCloud size={15}/> Prepare filing</Button>
    </PageHeading>
    <section className="document-intake-hub" aria-labelledby="document-intake-title">
      <div className="document-intake-copy">
        <div className="document-intake-eyebrow"><ShieldCheck size={13}/> FIRM DOCUMENT LIBRARY</div>
        <h2 id="document-intake-title">Keep every matter’s paperwork in order.</h2>
        <p>Choose where a new document belongs before preparing its filing details. Each destination keeps the client and matter context clear.</p>
        <div className="document-intake-meta"><span><Folder size={13}/> General records</span><span><UserRound size={13}/> Client files</span><span><BriefcaseBusiness size={13}/> Matter files</span></div>
      </div>
      <div className="document-intake-actions">
        <button type="button" className="document-intake-action" onClick={() => { openUpload(); setUploadScope('general'); }}>
          <span className="document-intake-icon"><Folder size={18}/></span>
          <span><strong>General filing</strong><small>Firm-wide policies and administration</small></span>
          <Plus size={16}/>
        </button>
        <button type="button" className="document-intake-action" onClick={() => { openUpload(); setUploadScope('client'); }}>
          <span className="document-intake-icon"><UserRound size={18}/></span>
          <span><strong>Client file</strong><small>Documents connected to a client</small></span>
          <Plus size={16}/>
        </button>
        <button type="button" className="document-intake-action" onClick={() => { openUpload(); setUploadScope('matter'); }}>
          <span className="document-intake-icon"><BriefcaseBusiness size={18}/></span>
          <span><strong>Matter file</strong><small>Documents for a specific legal matter</small></span>
          <Plus size={16}/>
        </button>
      </div>
    </section>
    <div className="stats-row document-library-stats">
      <div className="stat"><div className="stat-label"><FileText size={14}/> Firm document records</div><div className="stat-number">{totalDocuments}</div><div className="stat-comparison"><span>Across the firm</span></div></div>
      <div className="stat"><div className="stat-label"><UserRound size={14}/> Client-linked</div><div className="stat-number">{linkedCount}</div><div className="stat-comparison"><span>Among {docs.length} loaded records</span></div></div>
      <div className="stat"><div className="stat-label"><BriefcaseBusiness size={14}/> Matter-linked</div><div className="stat-number">{docs.filter(doc => !!doc.matter_id).length}</div><div className="stat-comparison"><span>Among loaded records</span></div></div>
      <div className="stat"><div className="stat-label"><Archive size={14}/> Needs filing</div><div className="stat-number">{quickViewCounts.needsFiling}</div><div className="stat-comparison"><span>Uncategorised or unassigned</span></div></div>
    </div>
    <div className="document-storage-readiness" role="status">
      <span className="document-storage-readiness-icon"><ShieldCheck size={16}/></span>
      <span><strong>Document library structure</strong><small>Filing records and organisation tools are available. Secure file upload, private storage and persistent folders still need to be connected before real client documents are stored here.</small></span>
      <span className="document-storage-readiness-status">Storage setup required</span>
    </div>
    {selectedDocumentIds.length > 0 && <div className="documents-bulk-toolbar">
      <div className="documents-bulk-summary"><strong>{selectedDocumentIds.length} selected</strong><span>Bulk changes apply to selected loaded records. Unchanged fields are preserved.</span></div>
      <div className="documents-bulk-controls">
        <select className="select-field" aria-label="Bulk filing category" disabled={bulkUpdateMutation.isPending} value={bulkCategory} onChange={event => setBulkCategory(event.target.value)}>
          <option value="__unchanged__">Keep category</option><option value="">Remove category</option>{categories.map(category => <option key={category} value={category}>{pretty(category)}</option>)}
        </select>
        <select className="select-field" aria-label="Bulk document status" disabled={bulkUpdateMutation.isPending} value={bulkStatus} onChange={event => setBulkStatus(event.target.value)}>
          <option value="__unchanged__">Keep status</option>{['draft','received','reviewed','final','archived'].map(status => <option key={status} value={status}>{pretty(status)}</option>)}
        </select>
        <select className="select-field" aria-label="Bulk matter association" disabled={bulkUpdateMutation.isPending} value={bulkMatter} onChange={event => setBulkMatter(event.target.value)}>
          <option value="__unchanged__">Keep matter</option><option value="">Unlink matter</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference || matter.title}</option>)}
        </select>
        <Button size="sm" disabled={bulkUpdateMutation.isPending || (bulkCategory === '__unchanged__' && bulkStatus === '__unchanged__' && bulkMatter === '__unchanged__')} onClick={() => bulkUpdateMutation.mutate()}>{bulkUpdateMutation.isPending ? 'Applying…' : 'Apply changes'}</Button>
        <Button size="sm" variant="ghost" disabled={bulkUpdateMutation.isPending} onClick={() => { setSelectedDocumentIds([]); setBulkCategory("__unchanged__"); setBulkStatus("__unchanged__"); setBulkMatter("__unchanged__"); }}>Clear selection</Button>
      </div>
    </div>}
    <section className="document-collection-switcher" aria-label="Browse filing destinations">
      <div className="document-collection-heading"><div><span>FILING DESTINATIONS</span><strong>Browse the library by where records belong</strong></div><small>Counts reflect loaded records</small></div>
      <div className="document-collection-options">
        <button type="button" className={filingScope === 'all' ? 'document-collection-option active' : 'document-collection-option'} aria-pressed={filingScope === 'all'} onClick={() => { setFilingScope('all'); setClientFilter('all'); setMatterFilter('all'); setFolder('All documents'); }}>
          <span className="document-collection-icon"><Archive size={17}/></span><span className="document-collection-label"><strong>All records</strong><small>Entire firm library</small></span><b>{docs.length}</b>
        </button>
        <button type="button" className={filingScope === 'general' ? 'document-collection-option active' : 'document-collection-option'} aria-pressed={filingScope === 'general'} onClick={() => { setFilingScope('general'); setClientFilter('all'); setMatterFilter('all'); setFolder('All documents'); }}>
          <span className="document-collection-icon"><Folder size={17}/></span><span className="document-collection-label"><strong>General</strong><small>Firm-wide records</small></span><b>{docs.filter(doc => !doc.matter_id).length}</b>
        </button>
        <button type="button" className={filingScope === 'client' ? 'document-collection-option active' : 'document-collection-option'} aria-pressed={filingScope === 'client'} onClick={() => { setFilingScope('client'); setClientFilter('all'); setMatterFilter('all'); setFolder('All documents'); }}>
          <span className="document-collection-icon"><UserRound size={17}/></span><span className="document-collection-label"><strong>Client files</strong><small>Linked to a client</small></span><b>{linkedCount}</b>
        </button>
        <button type="button" className={filingScope === 'matter' ? 'document-collection-option active' : 'document-collection-option'} aria-pressed={filingScope === 'matter'} onClick={() => { setFilingScope('matter'); setClientFilter('all'); setMatterFilter('all'); setFolder('All documents'); }}>
          <span className="document-collection-icon"><BriefcaseBusiness size={17}/></span><span className="document-collection-label"><strong>Matter files</strong><small>Assigned to a matter</small></span><b>{docs.filter(doc => !!doc.matter_id).length}</b>
        </button>
      </div>
    </section>
    <div className="document-quick-views" aria-label="Document status views for loaded records">
      <button type="button" className={quickView === 'all' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'all'} onClick={() => setQuickView('all')}><span>All records</span><strong>{quickViewCounts.all}</strong></button>
      <button type="button" className={quickView === 'review' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'review'} onClick={() => setQuickView('review')}><span>Needs review</span><strong>{quickViewCounts.review}</strong></button>
      <button type="button" className={quickView === 'final' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'final'} onClick={() => setQuickView('final')}><span>Final</span><strong>{quickViewCounts.final}</strong></button>
      <button type="button" className={quickView === 'archived' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'archived'} onClick={() => setQuickView('archived')}><span>Archived</span><strong>{quickViewCounts.archived}</strong></button>
      <button type="button" className={quickView === 'uncategorised' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'uncategorised'} onClick={() => setQuickView('uncategorised')}><span>Uncategorised</span><strong>{quickViewCounts.uncategorised}</strong></button>
      <button type="button" className={quickView === 'no-matter' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'no-matter'} onClick={() => setQuickView('no-matter')}><span>No matter linked</span><strong>{quickViewCounts.noMatter}</strong></button>
      <button type="button" className={quickView === 'needs-filing' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'needs-filing'} onClick={() => setQuickView('needs-filing')}><span>Needs filing</span><strong>{quickViewCounts.needsFiling}</strong></button>
      <button type="button" className={quickView === 'missing-client' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'missing-client'} disabled={mattersQuery.isPending || docsQuery.isPending || mattersQuery.isFetchingNextPage || docsQuery.isFetchingNextPage} onClick={() => { setQuickView('missing-client'); if (!relationshipReviewComplete) void loadAllRelationshipRecords(); }}><span>Matter missing client</span><strong>{relationshipReviewComplete ? quickViewCounts.missingClient : '—'}</strong></button>
      <button type="button" className={quickView === 'orphaned-matter' ? 'document-quick-view active' : 'document-quick-view'} aria-pressed={quickView === 'orphaned-matter'} disabled={mattersQuery.isPending || docsQuery.isPending || mattersQuery.isFetchingNextPage || docsQuery.isFetchingNextPage} onClick={() => { setQuickView('orphaned-matter'); if (!relationshipReviewComplete) void loadAllRelationshipRecords(); }}><span>Orphaned matter link</span><strong>{relationshipReviewComplete ? quickViewCounts.orphanedMatter : '—'}</strong></button>
    </div>
    {page.items.length > 0 && <div className="documents-selection-bar">
      <label className="documents-select-page"><input type="checkbox" checked={allPageSelected} disabled={bulkUpdateMutation.isPending} onChange={event => togglePageSelection(event.target.checked)}/> Select all {page.items.length} records on this page</label>
      {selectedDocumentIds.length > 0 && <span>{selectedDocumentIds.length} selected across loaded records</span>}
      <div className="documents-view-toggle" role="group" aria-label="Document view">
        <button type="button" aria-pressed={documentViewMode === 'list'} className={documentViewMode === 'list' ? 'active' : ''} onClick={() => setDocumentViewMode('list')}><List size={14}/> List</button>
        <button type="button" aria-pressed={documentViewMode === 'grid'} className={documentViewMode === 'grid' ? 'active' : ''} onClick={() => setDocumentViewMode('grid')}><LayoutGrid size={14}/> Cards</button>
      </div>
    </div>}
    {(quickView === 'missing-client' || quickView === 'orphaned-matter') && !relationshipReviewComplete ? <div className="notice-band document-cap-notice" role="status"><ShieldCheck size={15}/><span>{mattersQuery.isError || docsQuery.isError ? 'The relationship review could not load every matter and document record. Retry after the connection is restored.' : 'Loading all matter and document records to complete the relationship review. The count appears when the review is complete.'}</span></div> : (docsQuery.hasNextPage || clientsQuery.hasNextPage || mattersQuery.hasNextPage) && <div className="notice-band document-cap-notice"><ShieldCheck size={15}/><span>Older document, client and matter records are available to load below. Search, filters and filing selectors include records loaded so far.</span></div>}
    <div className="documents-layout">
      <aside className="documents-sidebar">
        <div className="documents-side-title">CATEGORY VIEWS</div>
        <button className={folder === 'All documents' ? 'document-folder active' : 'document-folder'} onClick={() => { setFilingScope('all'); setFolder('All documents'); }}><FolderOpen size={16}/> All documents <span>{totalDocuments}</span></button>
        {folderGroups.map(group => <div className="document-folder-group" key={group.name}><button className="document-folder-group-toggle" aria-expanded={expandedFolderGroups.includes(group.name)} onClick={() => setExpandedFolderGroups(current => current.includes(group.name) ? current.filter(name => name !== group.name) : [...current, group.name])}><span>{group.name}</span><ChevronDown size={14} className={expandedFolderGroups.includes(group.name) ? 'is-expanded' : ''}/></button>{expandedFolderGroups.includes(group.name) && group.items.map(item => <button key={item} className={folder === item ? 'document-folder active' : 'document-folder'} onClick={() => { setFilingScope('all'); setFolder(item); }}><Folder size={15}/><span className="document-client-name">{item}</span><span>{docs.filter(doc => getFolder(doc).toLowerCase() === item.toLowerCase()).length}</span></button>)}</div>) }
        <div className="documents-add-folder"><input className="field" aria-label="New folder name" placeholder="Add category view…" value={newFolder} onChange={event => setNewFolder(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') addFolder(); }}/><Button size="sm" variant="outline" onClick={addFolder} disabled={!newFolder.trim()} aria-label="Add category view"><Plus size={14}/></Button></div>
        <div className="documents-side-title client-folder-title">CLIENT FILES</div>
        <button className={clientFilter === 'all' ? 'document-folder active' : 'document-folder'} onClick={() => { setFilingScope('all'); setClientFilter('all'); setMatterFilter('all'); }}><UserRound size={15}/> All clients <span>{clients.length}</span></button>
        <div className="documents-client-controls"><input className="field" aria-label="Search clients" placeholder="Find a client…" value={clientSearch} onChange={event => setClientSearch(event.target.value)}/><select className="select-field" aria-label="Filter clients by status" value={clientStatusFilter} onChange={event => setClientStatusFilter(event.target.value)}><option value="all">Active & inactive</option><option value="active">Active only</option><option value="inactive">Inactive only</option></select></div>
        {sidebarClients.map(client => <button key={client.id} className={clientFilter === client.id ? 'document-folder active' : 'document-folder'} onClick={() => { setFilingScope('all'); setClientFilter(client.id); setMatterFilter('all'); }}><UserRound size={15}/><span className="document-client-name"><span>{client.name}</span><small>{pretty(client.status)}</small></span><span>{docs.filter(doc => getClient(doc)?.id === client.id).length}</span></button>)}
        {clientsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={clientsQuery.isFetchingNextPage} onClick={() => clientsQuery.fetchNextPage()}>{clientsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 clients'}</Button>}
        {!sidebarClients.length && <p className="documents-client-empty">No clients match this view.</p>}
        <div className="documents-side-title client-folder-title">MATTER FILES</div>
        <button className={matterFilter === 'all' && clientFilter === 'all' ? 'document-folder active' : 'document-folder'} onClick={() => { setClientFilter('all'); setMatterFilter('all'); }}><BriefcaseBusiness size={15}/> All matters <span>{matters.length}</span></button>
        <div className="documents-client-controls"><input className="field" aria-label="Search matters" placeholder="Find a matter or client…" value={matterSearch} onChange={event => setMatterSearch(event.target.value)}/></div>
        {sidebarMatters.map(matter => <button key={matter.id} className={matterFilter === matter.id ? 'document-folder active' : 'document-folder'} aria-pressed={matterFilter === matter.id} onClick={() => { setFilingScope('all'); setFolder('All documents'); setClientFilter(matter.client_id ?? 'unassigned'); setMatterFilter(matter.id); }}><BriefcaseBusiness size={15}/><span className="document-client-name"><span>{matter.title}</span><small>{matter.reference || clients.find(client => client.id === matter.client_id)?.name || 'No client linked'}</small></span><span>{docs.filter(doc => doc.matter_id === matter.id).length}</span></button>)}
        {mattersQuery.hasNextPage && <Button size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 matters'}</Button>}
        {!sidebarMatters.length && <p className="documents-client-empty">No matters match this search.</p>}
        <button className={clientFilter === 'unassigned' && matterFilter === 'all' ? 'document-folder active' : 'document-folder'} onClick={() => { setFilingScope('general'); setClientFilter('unassigned'); setMatterFilter('all'); }}><Archive size={15}/> General / unassigned</button>
      </aside>
      <section className="documents-main">
        <div className="documents-toolbar"><div><h2>{clientFilter !== 'all' && clientFilter !== 'unassigned' ? clients.find(item => item.id === clientFilter)?.name ?? folder : clientFilter === 'unassigned' ? 'General / unassigned' : folder}</h2><p>{visible.length ? `Showing ${page.start}–${page.end} of ${visible.length} matching loaded records · ${totalDocuments} total firm records` : `0 of ${docs.length} loaded records`}</p></div><div className="documents-toolbar-actions"><div className="directory-search"><Search size={14}/><input className="field" placeholder="Search loaded records by name, client or matter…" aria-label="Search documents" value={search} onChange={event => setSearch(event.target.value)}/></div><Button size="sm" variant="outline" onClick={exportDocuments} disabled={!visible.length} title="Export the currently filtered, loaded records"><Download size={14}/> Export CSV</Button></div></div>
        <div className="documents-filters">
          <label><Filter size={13}/><span>Status</span><select className="select-field" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{statuses.map(status => <option key={status} value={status}>{pretty(status)}</option>)}</select></label>
          <label><BriefcaseBusiness size={13}/><span>Matter</span><select className="select-field" value={matterFilter} onChange={event => setMatterFilter(event.target.value)}><option value="all">All matters</option>{visibleMatters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
          <label><span>Added</span><select className="select-field" value={dateRange} onChange={event => setDateRange(event.target.value as DocumentDateRange)}><option value="all">Any time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label>
          <label><Tag size={13}/><span>Category</span><select className="select-field" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map(category => <option key={category} value={category}>{pretty(category)}</option>)}</select></label>
          <label><ArrowDownUp size={13}/><span>Sort</span><select className="select-field" value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option><option value="client">Client</option></select></label>
          {(search || folder !== 'All documents' || clientFilter !== 'all' || matterFilter !== 'all' || statusFilter !== 'all' || categoryFilter !== 'all' || quickView !== 'all' || dateRange !== 'all' || filingScope !== 'all') && <button className="documents-clear-filters" onClick={clearFilters}>Clear filters</button>}
        </div>
        {mattersQuery.hasNextPage && <div className="documents-load-more"><span>Loaded {matters.length} matters</span><Button size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 matters'}</Button></div>}
        {busy ? (
          <div className="notice-band">Loading firm document records…</div>
        ) : docsQuery.error || clientsQuery.error || mattersQuery.error ? (
          <div className="notice-band" role="alert">{(docsQuery.error || clientsQuery.error || mattersQuery.error)?.message}</div>
        ) : visible.length ? (
          <>
            {documentViewMode === 'list' ? (
              <div className="table-wrap documents-list-view">
                <table className="data-table">
                  <thead><tr><th aria-label="Selection"/><th>Document</th><th>Client</th><th>Matter</th><th>Category</th><th>Status</th><th>Date added</th><th/></tr></thead>
                  <tbody>{page.items.map(doc => {
                    const client = getClient(doc);
                    const matter = getMatter(doc.matter_id);
                    return <tr key={doc.id}>
                      <td><input type="checkbox" aria-label={`Select ${doc.name}`} checked={selectedDocumentIds.includes(doc.id)} disabled={bulkUpdateMutation.isPending} onChange={event => toggleDocumentSelection(doc.id, event.target.checked)}/></td>
                      <td><div className="document-list-name"><span className="document-list-file-icon"><FileText size={15}/></span><div className="document-list-file-copy"><button type="button" className="document-list-open" title={`Open ${doc.name}`} onClick={() => { setEditingDocument(false); setSelectedDoc(doc); }}>{doc.name}</button><span className="document-list-type">{getDocumentFileExtension(doc.name)}</span></div></div></td>
                      <td>{client?.name ?? (matter ? 'Client record unavailable' : 'General filing')}</td>
                      <td>{matter ? (matter.reference ? matter.reference + ' · ' : '') + matter.title : '—'}</td>
                      <td>{getFolder(doc)}</td>
                      <td><span className="status status-neutral">{pretty(doc.status)}</span></td>
                      <td className="mono">{formatDocumentDate(doc.created_at)}</td>
                      <td><Button size="sm" variant="ghost" onClick={() => { setEditingDocument(false); setSelectedDoc(doc); }}><Eye size={13}/> View</Button></td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
            ) : (
              <div className="documents-grid">
                {page.items.map(doc => {
                  const client = getClient(doc);
                  const matter = getMatter(doc.matter_id);
                  return (
                    <article className="document-card" key={doc.id}>
                      <label className="document-card-select"><input type="checkbox" aria-label={`Select ${doc.name}`} checked={selectedDocumentIds.includes(doc.id)} disabled={bulkUpdateMutation.isPending} onChange={event => toggleDocumentSelection(doc.id, event.target.checked)}/><span className="sr-only">Select document</span></label><div className="document-card-icon"><FileText size={22}/><span className="document-card-file-type">{getDocumentFileExtension(doc.name)}</span></div>
                      <div className="document-card-body">
                        <strong title={doc.name}>{doc.name}</strong>
                        <span>{getFolder(doc)}</span>
                        <div className="document-card-meta">
                          {client ? <span><UserRound size={12}/>{client.name}</span> : <span><Folder size={12}/>{matter ? 'Client record unavailable' : 'General filing'}</span>}
                          {matter && <span><BriefcaseBusiness size={12}/>{matter.reference || matter.title}</span>}
                        </div>
                        <div className="document-card-footer">
                          <span className="status status-neutral">{pretty(doc.status)}</span>
                          <time>{formatDocumentDate(doc.created_at)}</time>
                        </div>
                        <button className="document-open-button" onClick={() => { setEditingDocument(false); setSelectedDoc(doc); }}><Eye size={13}/> View details</button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            <div className="documents-pagination" aria-label="Document pages">
              <label>Rows per page<select className="select-field" value={documentPageSize} onChange={event => setDocumentPageSize(Number(event.target.value))}><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
              <span>Page {page.page} of {page.pageCount}</span>
              <div>
                <Button size="sm" variant="outline" disabled={page.page <= 1} onClick={() => setDocumentPage(current => Math.max(1, current - 1))}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page.page >= page.pageCount} onClick={() => setDocumentPage(current => Math.min(page.pageCount, current + 1))}>Next</Button>
              </div>
            </div>
            {docsQuery.hasNextPage && <div className="documents-load-more"><span>Loaded {docs.length} of {totalDocuments} document records</span><Button size="sm" variant="outline" disabled={docsQuery.isFetchingNextPage} onClick={() => docsQuery.fetchNextPage()}>{docsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 documents'}</Button></div>}
          </>
        ) : (
          <div className="empty-state">
            <FolderOpen size={28}/>
            <h2>{docs.length ? 'No matching documents' : 'No documents in this view'}</h2>
            <p>{docs.length ? 'Try changing your search or filters.' : 'File a document to start building the firm’s organised library.'}</p>
            {docs.length ? <Button size="sm" variant="outline" onClick={clearFilters}>Clear filters</Button> : <Button size="sm" onClick={openUpload}><UploadCloud size={14}/> Prepare filing</Button>}
            {docsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={docsQuery.isFetchingNextPage} onClick={() => docsQuery.fetchNextPage()}>{docsQuery.isFetchingNextPage ? 'Loading…' : 'Load older records'}</Button>}
          </div>
        )}
      </section>
    </div>
    <div className="documents-security-note"><ShieldCheck size={17}/><div><strong>Private legal document storage is a core requirement.</strong><p>This screen displays existing document records only. Upload, download, version history, persistent folders and storage security require a separately reviewed backend implementation. Do not store real client files here yet.</p></div></div>
    {showUpload && <div className="overlay" onClick={() => setShowUpload(false)}>
      <div className="dialog-panel dialog-wide document-dialog" role="dialog" aria-modal="true" aria-label="Prepare filing" onClick={event => event.stopPropagation()}>
        <div className="dialog-header"><h2>Prepare filing</h2><Button size="icon" variant="ghost" onClick={() => setShowUpload(false)} aria-label="Close"><X/></Button></div>
        <p className="sample-note">Prepare a filing batch and review its destination. This is a local preview only; no files or filing details are saved to storage.</p>
        <div className="document-filing-destination">
          <label className="field-label">Filing destination</label>
          <div className="document-scope-options" role="group" aria-label="Choose filing destination">
            <button type="button" className={uploadScope === 'general' ? 'active' : ''} aria-pressed={uploadScope === 'general'} onClick={() => { setUploadScope('general'); setUploadClient(''); setUploadMatter(''); }}><Folder size={15}/> General filing</button>
            <button type="button" className={uploadScope === 'client' ? 'active' : ''} aria-pressed={uploadScope === 'client'} onClick={() => { setUploadScope('client'); setUploadMatter(''); }}><UserRound size={15}/> Client</button>
            <button type="button" className={uploadScope === 'matter' ? 'active' : ''} aria-pressed={uploadScope === 'matter'} onClick={() => setUploadScope('matter')}><BriefcaseBusiness size={15}/> Matter</button>
          </div>
        </div>
        <div className="form-grid">
          <label className="field-label">File in folder
            <select className="select-field" value={uploadFolder} onChange={event => setUploadFolder(event.target.value)}>{allFolders.map(item => <option key={item}>{item}</option>)}</select>
          </label>
          {uploadScope !== 'general' && <>
            <label className="field-label">Find client
              <input className="field" value={uploadClientSearch} onChange={event => setUploadClientSearch(event.target.value)} placeholder="Search active or inactive clients…"/>
              <select className="select-field" value={uploadClient} onChange={event => { setUploadClient(event.target.value); setUploadMatter(''); }}>
                <option value="">Choose a client</option>
                {uploadClients.map(client => <option key={client.id} value={client.id}>{client.name} ({client.status})</option>)}
              </select>
            </label>
            {clientsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={clientsQuery.isFetchingNextPage} onClick={() => clientsQuery.fetchNextPage()}>{clientsQuery.isFetchingNextPage ? 'Loading clients…' : 'Load next 100 clients'}</Button>}
          </>}
          {uploadScope === 'matter' && <>
            <label className="field-label">Choose matter
              <select className="select-field" value={uploadMatter} onChange={event => setUploadMatter(event.target.value)} disabled={!uploadClient}>
                <option value="">Choose a matter</option>
                {matters.filter(matter => matter.client_id === uploadClient).map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}
              </select>
            </label>
            {mattersQuery.hasNextPage && <Button size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading matters…' : 'Load next 100 matters'}</Button>}
          </>}
          <label className="field-label">Description (optional)<textarea className="field document-description" value={uploadDescription} onChange={event => setUploadDescription(event.target.value)} placeholder="Briefly describe this filing batch…"/></label>
          <label className="field-label">Tags (optional)<input className="field" value={uploadTags} onChange={event => setUploadTags(event.target.value)} placeholder="e.g. signed, urgent, court filing"/></label>
        </div>
        <label className={isDropActive ? "document-dropzone drag-active" : "document-dropzone"} onDragOver={event => { event.preventDefault(); setIsDropActive(true); }} onDragLeave={() => setIsDropActive(false)} onDrop={event => { event.preventDefault(); setIsDropActive(false); addFilesToQueue(event.dataTransfer.files); }}>
          <UploadCloud size={25}/>
          <strong>{selectedFiles.length ? `${selectedFiles.length} document${selectedFiles.length === 1 ? '' : 's'} selected` : 'Choose documents'}</strong>
          <span>{selectedFiles.length ? 'Select more files to add them to this filing queue' : 'Select one or more files from your device'}</span>
          <input type="file" multiple onChange={event => { addFilesToQueue(event.currentTarget.files ?? []); event.currentTarget.value = ''; }}/>
        </label>
        {selectedFiles.length > 0 && <div className="document-selected-files">
          <div className="document-selected-files-header"><strong>Filing queue</strong><span>{selectedFiles.length} files · {formatDocumentFileSize(queueTotalBytes)} total</span><Button size="sm" variant="ghost" onClick={() => { setSelectedFiles([]); setFileCategories({}); setFileStatuses({}); }}>Clear queue</Button></div>
          {selectedFiles.map(file => <div className="document-selected-file" key={fileQueueKey(file)}>
            <div className="document-selected-file-info"><strong>{file.name}</strong><span>{getDocumentFileExtension(file.name)} · {formatDocumentFileSize(file.size)} · Last modified {Number.isFinite(file.lastModified) ? formatDocumentDate(new Date(file.lastModified).toISOString()) : 'Date unavailable'}</span></div>
            <div className="document-selected-file-fields">
              <label>Category<select className="select-field" value={fileCategories[fileQueueKey(file)] ?? uploadFolder} onChange={event => setFileCategories(current => ({ ...current, [fileQueueKey(file)]: event.target.value }))}>{allFolders.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>Status<select className="select-field" value={fileStatuses[fileQueueKey(file)] ?? 'received'} onChange={event => setFileStatuses(current => ({ ...current, [fileQueueKey(file)]: event.target.value }))}>{['draft','received','reviewed','final','archived'].map(value => <option key={value} value={value}>{pretty(value)}</option>)}</select></label>
            </div>
            <Button size="sm" variant="outline" onClick={() => { const key = fileQueueKey(file); setSelectedFiles(current => current.filter(item => item !== file)); setFileCategories(current => { const next = { ...current }; delete next[key]; return next; }); setFileStatuses(current => { const next = { ...current }; delete next[key]; return next; }); }}><X size={13}/> Remove</Button>
          </div>)}
        </div>}
        {duplicateFiles.length > 0 && <div className="notice-band document-duplicate-notice" role="status">
          <ShieldCheck size={15}/>
          <div><strong>Possible duplicate files</strong><p>{duplicateFiles.length} selected file{duplicateFiles.length === 1 ? '' : 's'} match existing document metadata. Compare records before proceeding. File contents are not compared.</p>
            <div className="document-duplicate-matches">
              {duplicateFiles.map(({ file, matches }) => <div className="document-duplicate-file" key={`${file.name}-${file.size}-${file.lastModified}`}>
                <strong>{file.name}</strong>
                {matches.map(document => <button type="button" key={document.id} onClick={() => { setSelectedDoc(document); setShowUpload(false); }}>
                  <span>{document.name}</span><small>{pretty(document.status)} · {formatDocumentDate(document.created_at)}</small><span className="document-duplicate-review">Review record</span>
                </button>)}
              </div>)}
            </div>
          </div>
        </div>}
        <div className="document-filing-summary">
          <strong>Filing summary</strong>
          <span><UserRound size={13}/>{uploadScope === 'general' ? 'General firm filing' : selectedUploadClient ? selectedUploadClient.name + ' (' + selectedUploadClient.status + ')' : 'Choose a client'}</span>
          {uploadScope === 'matter' && <span><BriefcaseBusiness size={13}/>{matters.find(matter => matter.id === uploadMatter)?.title ?? 'Choose a matter'}</span>}
          <span><Folder size={13}/>{selectedFiles.length ? 'Categories: ' + queueCategorySummary.map(item => item.value + ' × ' + item.count).join(', ') : 'Default category: ' + uploadFolder}</span>
          {selectedFiles.length > 0 && <span><Tag size={13}/>{'Statuses: ' + queueStatusSummary.map(item => pretty(item.value) + ' × ' + item.count).join(', ')}</span>}
          <span><FileText size={13}/>{selectedFiles.length} files · {formatDocumentFileSize(queueTotalBytes)} total</span>
        </div>
        <div className="notice-band"><ShieldCheck size={15}/> This screen only previews the filing plan. Real uploads, folder persistence and private storage are not connected; do not use it for real client files.</div>
        <div className="heading-actions"><Button variant="outline" onClick={() => setShowUpload(false)}>Cancel</Button><Button disabled title="Secure storage is not connected">Upload unavailable until secure storage is connected</Button></div>
      </div>
    </div>}
    {selectedDoc && <div className="overlay" onClick={() => { setSelectedDoc(null); setEditingDocument(false); }}><div className="dialog-panel dialog-wide document-detail-dialog" role="dialog" aria-modal="true" aria-label="Document details" onClick={event => event.stopPropagation()}><div className="dialog-header"><div className="document-detail-title"><div className="document-card-icon"><FileText size={22}/></div><div><h2>{selectedDoc.name}</h2><p>Document record details</p></div></div><Button size="icon" variant="ghost" onClick={() => { setSelectedDoc(null); setEditingDocument(false); }} aria-label="Close"><X/></Button></div>{editingDocument ? <div className="document-edit-form"><div className="form-grid"><label className="field-label">Document name<input className="field" value={editDocumentName} maxLength={255} onChange={event => setEditDocumentName(event.target.value)}/></label><label className="field-label">Filing category<input className="field" value={editDocumentCategory} maxLength={100} onChange={event => setEditDocumentCategory(event.target.value)} placeholder="e.g. Agreements, Evidence"/></label><label className="field-label">Status<select className="select-field" value={editDocumentStatus} onChange={event => setEditDocumentStatus(event.target.value)}>{[...new Set([...statuses, selectedDoc.status])].map(status => <option key={status} value={status}>{pretty(status)}</option>)}</select></label><label className="field-label">Matter association<select className="select-field" value={editDocumentMatter} onChange={event => setEditDocumentMatter(event.target.value)}><option value="">No matter linked</option>{matters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label></div>{updateDocumentMutation.error && <div className="notice-band" role="alert">{updateDocumentMutation.error.message}</div>}<div className="heading-actions"><Button variant="outline" onClick={() => { setEditingDocument(false); updateDocumentMutation.reset(); }}>Cancel</Button><Button disabled={!editDocumentName.trim() || updateDocumentMutation.isPending} onClick={() => updateDocumentMutation.mutate()}>{updateDocumentMutation.isPending ? 'Saving…' : 'Save filing details'}</Button></div></div> : <><div className="document-detail-path" aria-label="Filing location"><span>Firm library</span><span aria-hidden="true">›</span><span>{selectedClient?.name ?? (selectedMatter ? 'Client record unavailable' : 'General filing')}</span><span aria-hidden="true">›</span><span>{selectedMatter?.reference || selectedMatter?.title || 'Unassigned'}</span><span aria-hidden="true">›</span><strong>{getFolder(selectedDoc)}</strong></div><div className="document-detail-grid"><div><span>Filing category</span><strong>{getFolder(selectedDoc)}</strong></div><div><span>Record status</span><strong>{pretty(selectedDoc.status)}</strong></div><div><span>Client</span><strong>{selectedClient?.name ?? (selectedMatter ? 'Client record unavailable' : 'General / unassigned')}</strong></div><div><span>Matter</span><strong>{selectedDoc.matter_id ? selectedMatter ? (selectedMatter.reference ? selectedMatter.reference + ' · ' : '') + selectedMatter.title : 'Matter record unavailable' : 'No matter linked'}</strong></div><div><span>Date added</span><strong>{formatDocumentDate(selectedDoc.created_at, true)}</strong></div><div><span>Record ID</span><strong className="document-id">{selectedDoc.id}</strong></div></div><div className="document-detail-panels"><section className="document-detail-panel"><div className="document-detail-panel-heading"><HardDrive size={17}/><div><strong>File availability</strong><span>Original document</span></div></div><p>This entry currently stores filing metadata only. The original file cannot yet be previewed, downloaded or shared.</p><span className="document-detail-state">Storage not connected</span></section><section className="document-detail-panel"><div className="document-detail-panel-heading"><History size={17}/><div><strong>Version history</strong><span>Document revisions</span></div></div><p>Version tracking will show previous files, upload dates and the staff member responsible for each revision.</p><span className="document-detail-state">No version records available</span></section></div><div className="heading-actions">{selectedClient && <Button size="sm" variant="outline" onClick={() => { setSearch(''); setFolder('All documents'); setQuickView('all'); setStatusFilter('all'); setCategoryFilter('all'); setDateRange('all'); setMatterFilter('all'); setClientFilter(selectedClient.id); setSelectedDoc(null); }}>View client file</Button>}{selectedMatter && <Button size="sm" variant="outline" onClick={() => { setSearch(''); setFolder('All documents'); setQuickView('all'); setStatusFilter('all'); setCategoryFilter('all'); setDateRange('all'); setClientFilter(selectedMatter.client_id ?? 'unassigned'); setMatterFilter(selectedMatter.id); setSelectedDoc(null); }}>View matter file</Button>}<Button variant="outline" onClick={() => { setEditDocumentName(selectedDoc.name); setEditDocumentCategory(selectedDoc.category ?? ''); setEditDocumentStatus(selectedDoc.status); setEditDocumentMatter(selectedDoc.matter_id ?? ''); updateDocumentMutation.reset(); setEditingDocument(true); }}>Edit filing details</Button><Button variant="outline" onClick={() => { setSelectedDoc(null); setEditingDocument(false); }}>Close details</Button></div></>}</div></div>}
  </div>;
}
