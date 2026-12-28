import { releaseNotice } from '@/lib/legalos/quarantine';
import { useFilingReview } from './filing-review';
import { recovery,hasRecovery,forgetRecovery,purgeExpired,type Recovery,type Pending } from '@/lib/legalos/filing-recovery';
import {confirmFiling,fileBatches,fileQueueKey,queuePage} from '@/lib/legalos/filing-queue';
import { Link, useBlocker } from "@tanstack/react-router";
import { bulkDestination, initialBulk } from '@/lib/legalos/bulk-filing';
import { validateNewUpload } from '@/lib/legalos/document-file-signature';
import { DocumentExport } from './document-export';
import { DocumentPreview } from './document-preview';
import { readDocumentPreview } from '@/lib/legalos/document-preview';
import { DocumentIntegrity } from './document-integrity';
import { categoryCounts, registerDays } from '@/lib/legalos/document-register';
import { saveDocumentDownload } from '@/lib/legalos/document-download';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Archive, ArrowDownUp, BriefcaseBusiness, Download, FileText, Folder, FolderOpen, FolderPlus, HardDrive, History, Pencil, Search, ShieldCheck, Tag, UploadCloud, UserRound, X, Eye, Filter, ChevronDown, ChevronRight, Columns3, LayoutGrid, List, Bookmark, BookmarkPlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { PageHeading } from '@/components/legalos/primitives';
import { useFirm } from '@/components/legalos/firm-context';
import { FirmOnboarding } from '@/components/legalos/firm-settings';
import { useGlobalSearchRequest } from '@/components/legalos/global-search-context';
import { getFirmDocumentDefaults, createFirmDocumentDownloadUrl, createFirmDocumentFolder, createFirmDocumentUpload, createFirmDocumentVersion, finalizeFirmDocumentVersion, failFirmDocumentVersion, getFirmDocumentVersions, getFirmDocumentActivity, createFirmDocumentVersionPreviewUrl, createFirmDocumentVersionDownloadUrl, cleanupFailedFirmDocumentVersion, recordFirmDocumentVersionChecksum, findFirmDocumentDuplicates, deleteFirmDocumentFolder, getFirmDocumentFolders, getFirmDocumentById, getFirmDocumentPage, getFirmDocumentSavedViews, saveFirmDocumentSavedView, deleteFirmDocumentSavedView, importFirmDocumentSavedViews, getFirmDocumentLibraryPreferences, saveFirmDocumentLibraryPreferences, getFirmRecords, markFirmDocumentUploadFailed, moveFirmDocumentFolder, renameFirmDocumentFolder, updateFirmDocument } from '@/lib/legalos/firm.functions';
import { supabase } from '@/integrations/supabase/client';
import { ResumableUploadPausedError, uploadLegalDocument } from '@/lib/legalos/resumable-document-upload';
import { formatDocumentUploadFailure, parseDocumentTags, buildDocumentCsv, buildDocumentFilingManifestCsv, compareDocumentDates, countDocumentQueueValues, findPotentialDocumentDuplicates, formatDocumentDate, getDocumentQuickViewCounts, matchesDocumentQuickView, paginateItems, uniqueDocumentCategories, matchesDocumentDateRange, formatDocumentFileSize, getDocumentFileExtension, buildDocumentFolderPathMap, countDocumentsInFolderTrees, getDocumentFolderBreadcrumbs, getDocumentFolderDescendantIds, getCompatibleDocumentFolderParents, getVisibleDocumentFolderIds, type DocumentDateRange, type DocumentQuickView } from '@/lib/legalos/document-utils';

type Doc = { id: string; name: string; category: string | null; description?: string | null; tags?: string[]; status: string; client_id: string | null; matter_id: string | null; matter_client_id?: string | null; matter_exists?: boolean; folder_id: string | null; storage_path?: string | null; file_size?: number | null; mime_type?: string | null; current_version_id?: string | null; created_at: string };
type DocumentFolder = { id: string; firm_id: string; parent_id: string | null; name: string; scope: 'firm' | 'client' | 'matter'; client_id: string | null; matter_id: string | null; created_at: string; updated_at: string };
type Client = { id: string; name: string; status: string };
type Matter = { id: string; client_id: string | null; title: string; reference: string | null };
const folders = ['Client documents', 'Correspondence', 'Court documents', 'Drafts', 'Evidence', 'Financial', 'Identification', 'Other'];
const getFolder = (doc: Doc) => doc.category?.trim() ? pretty(doc.category.trim()) : 'Uncategorised';
const pretty = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const revisionKey = (file: File) => `${file.name}|${file.size}|${file.lastModified}`;
type DocumentColumnKey = 'client' | 'matter' | 'folder' | 'category' | 'status' | 'fileSize' | 'dateAdded';
const documentColumnOptions: { key: DocumentColumnKey; label: string }[] = [
  { key: 'client', label: 'Client' },
  { key: 'matter', label: 'Matter' },
  { key: 'folder', label: 'Folder' },
  { key: 'category', label: 'Category' },
  { key: 'status', label: 'Status' },
  { key: 'fileSize', label: 'File size' },
  { key: 'dateAdded', label: 'Date added' },
];
const defaultDocumentColumns: Record<DocumentColumnKey, boolean> = {
  client: true, matter: true, folder: true, category: true, status: true, fileSize: true, dateAdded: true,
};
type SavedDocumentViewFilters = {
  search: string; folder: string; folderId: string; clientFilter: string; matterFilter: string;
  statusFilter: string; categoryFilter: string; sortBy: string; quickView: DocumentQuickView;
  recentOnly: boolean; dateRange: DocumentDateRange; filingScope: 'all' | 'unlinked' | 'client' | 'matter';
};
type SavedDocumentView = { id: string; name: string; filters: SavedDocumentViewFilters; updatedAt: string };
const getSavedDocumentViewStorageKey = (firmId: string) => `legalos:document-saved-views:v1:${firmId}`;

export function DocumentsWorkspace() {
  const { firm, userId } = useFirm();
  return <ScopedDocumentsWorkspace key={JSON.stringify([firm?.id,userId])}/>;
}

function ScopedDocumentsWorkspace() {
  const { firm, role, userId } = useFirm();
  const { request: searchRequest, clearRequest: clearSearchRequest } = useGlobalSearchRequest();
  const firmId = firm?.id ?? '';
  const checkForContentDuplicates = async (contentSha256: string, excludeDocumentId?: string) => {
    try {
      const duplicates = await findFirmDocumentDuplicates({ data: {
        firmId, contentSha256, excludeDocumentId,
      } });
      if (duplicates.length) {
        const names = duplicates.slice(0, 3).map(item => item.document_name);
        const remaining = duplicates.length - names.length;
        toast.warning('Possible duplicate document content', {
          description: names.join(', ') + (remaining > 0 ? ` and ${remaining} more` : '') + '. Compare the existing records before relying on this upload.',
          duration: 9000,
        });
      }
    } catch {
      // Duplicate lookup is advisory; it must never prevent a valid document upload.
    }
  };
  const get = useServerFn(getFirmRecords);
  const getDocumentDefaults = useServerFn(getFirmDocumentDefaults);
  const documentDefaultsQuery = useQuery({
    queryKey: ['firm', firmId, 'document-filing-defaults'],
    queryFn: () => getDocumentDefaults({ data: { firmId } }),
    enabled: !!firmId,
    staleTime: 60_000,
  });
  const [search, setSearch] = useState('');
  const [documentSearchQuery, setDocumentSearchQuery] = useState('');
  useEffect(() => {
    const timeout = window.setTimeout(() => setDocumentSearchQuery(search.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);
  const [folder, setFolder] = useState('All documents');
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState('');
  const [renamedFolderName, setRenamedFolderName] = useState('');
  const [moveFolderParentId, setMoveFolderParentId] = useState('');
  const [uploadFolderId, setUploadFolderId] = useState('');
  const [editDocumentFolderId, setEditDocumentFolderId] = useState('');
  const [clientFilter, setClientFilter] = useState('all');
  const [matterFilter, setMatterFilter] = useState('all');
  const [expandedFolderGroups, setExpandedFolderGroups] = useState<string[]>(['Client work', 'Legal work', 'Administration']);
  const [expandedPersistentFolderIds, setExpandedPersistentFolderIds] = useState<string[]>([]);
  const [documentPreferencesLoadedFirmId, setDocumentPreferencesLoadedFirmId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [expandedClientIds, setExpandedClientIds] = useState<string[]>([]);
  const [relationshipReviewRequestedFor, setRelationshipReviewRequestedFor] = useState('');
  const [relationshipReviewLoading, setRelationshipReviewLoading] = useState(false);
  const [relationshipReviewError, setRelationshipReviewError] = useState('');
  const [matterSearch, setMatterSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState('all');
  const [uploadClientSearch, setUploadClientSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [browse, setBrowse] = useState<string | null>(null);
  const [quickView, setQuickView] = useState<DocumentQuickView>('all');
  const [recentOnly, setRecentOnly] = useState(false);
  const [filingScope, setFilingScope] = useState<'all' | 'unlinked' | 'client' | 'matter'>('all');
  const [dateRange, setDateRange] = useState<DocumentDateRange>('all');
  const [documentPage, setDocumentPage] = useState(1);
  const [documentPageSize, setDocumentPageSize] = useState(25);
  const [documentViewMode, setDocumentViewMode] = useState<'list' | 'grid'>('list');
  const [documentDensity, setDocumentDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [visibleDocumentColumns, setVisibleDocumentColumns] = useState<Record<DocumentColumnKey, boolean>>(defaultDocumentColumns);
  const [activeSavedViewId, setActiveSavedViewId] = useState('');
  const [showSaveDocumentView, setShowSaveDocumentView] = useState(false);
  const [newSavedDocumentViewName, setNewSavedDocumentViewName] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [fileCategories, setFileCategories] = useState<Record<string, string>>({});
  const [fileStatuses, setFileStatuses] = useState<Record<string, string>>({});
  const [fileDescriptions, setFileDescriptions] = useState<Record<string, string>>({});
  const [fileTags, setFileTags] = useState<Record<string, string>>({});
  const [isDropActive, setIsDropActive] = useState(false);
  const [uploadScope, setUploadScope] = useState<'general' | 'client' | 'matter'>('general');
  const [uploadFolder, setUploadFolder] = useState('Other');
  const [uploadClient, setUploadClient] = useState('');
  const [uploadMatter, setUploadMatter] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadTags, setUploadTags] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<Doc | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [bulk, setBulk] = useState(initialBulk);
  const { category: bulkCategory, status: bulkStatus, client: bulkClient, matter: bulkMatter, folder: bulkFolder } = bulk;
  const [editingDocument, setEditingDocument] = useState(false);
  const [editDocumentName, setEditDocumentName] = useState('');
  const [editDocumentCategory, setEditDocumentCategory] = useState('');
  const [editDocumentDescription, setEditDocumentDescription] = useState('');
  const [editDocumentTags, setEditDocumentTags] = useState('');
  const [editDocumentStatus, setEditDocumentStatus] = useState('draft');
  const [editDocumentMatter, setEditDocumentMatter] = useState('');
  const [editDocumentClient, setEditDocumentClient] = useState('');
  const queryClient = useQueryClient();
  const updateDocument = useServerFn(updateFirmDocument);
  const createDocumentFolder = useServerFn(createFirmDocumentFolder);
  const renameDocumentFolder = useServerFn(renameFirmDocumentFolder);
  const moveDocumentFolder = useServerFn(moveFirmDocumentFolder);
  const deleteDocumentFolder = useServerFn(deleteFirmDocumentFolder);
  const createDocumentUpload = useServerFn(createFirmDocumentUpload);
  const markDocumentUploadFailed = useServerFn(markFirmDocumentUploadFailed);
  const createDocumentDownloadUrl = useServerFn(createFirmDocumentDownloadUrl);
  const getDocumentVersions = useServerFn(getFirmDocumentVersions);
  const getDocumentActivity = useServerFn(getFirmDocumentActivity);
  const createDocumentVersion = useServerFn(createFirmDocumentVersion);
  const finalizeDocumentVersion = useServerFn(finalizeFirmDocumentVersion);
  const failDocumentVersion = useServerFn(failFirmDocumentVersion);
  const downloadDocumentVersionUrl = useServerFn(createFirmDocumentVersionDownloadUrl);
  const previewDocumentVersionUrl = useServerFn(createFirmDocumentVersionPreviewUrl);
  const cleanupDocumentVersion = useServerFn(cleanupFailedFirmDocumentVersion);
  const [versionFileInput, setVersionFileInput] = useState<HTMLInputElement | null>(null);
  const [versionUploadPending, setVersionUploadPending] = useState(false);
  const [versionUploadProgress, setVersionUploadProgress] = useState('');
  const resumeVersionInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const [pendingVersionUploads, setPendingVersionUploads] = useState<Record<string, { documentId: string; fileName: string; fileSize: number; lastModified: number; versionId: string; storagePath: string; mimeType: string }>>({});
  const [previewingVersionId, setPreviewingVersionId] = useState('');
  const [previewedDocument, setPreviewedDocument] = useState<{ documentId: string; versionId: string; file: Blob; name: string } | null>(null);
  const [queueIndex,setQueueIndex]=useState(0);

  const pauseQueue=useRef(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [pendingDocumentUploads,setPendingDocumentUploads]=useState<Record<string,Pending>>({});
  const recoveryScope=JSON.stringify([firmId,userId]);
  const [saved,setSaved]=useState<Recovery|null>(null);
  const [recoverable,setRecoverable]=useState(()=>hasRecovery(recoveryScope));
  const [saving,setSaving]=useState(false);
  const [savedCount,setSavedCount]=useState(0);
  const review = useFilingReview(selectedFiles, showUpload && !saved && !saving, () => setQueueIndex(0));
  const filingPage = queuePage(review.visible, queueIndex);
  useEffect(()=>{void purgeExpired().catch(()=>{});},[]);
  const discardSaved=()=>{
    forgetRecovery(recoveryScope);
    setSaved(null);setRecoverable(false);
  };
  const saveQueue=async()=>{
    setSavedCount(0);
    if(selectedFiles.reduce((total,file)=>total+file.size,0)>256*1024*1024){toast.error("For reload protection, split this queue into batches of 256 MiB or less.");return;}
    setSaving(true);
    try{
      if(!navigator.locks)throw Error();
      const queue=await recovery(recoveryScope,true);
      await queue.save(selectedFiles,{scope:uploadScope,client:uploadClient,matter:uploadMatter,folderId:uploadFolderId,category:uploadFolder,description:uploadDescription,tags:uploadTags},
        {category:fileCategories,status:fileStatuses,description:fileDescriptions,tags:fileTags},pendingDocumentUploads,setSavedCount);
      setSaved(queue);setRecoverable(true);
    }catch{toast.error("Could not save this queue. Check available browser storage. Keep the tab open.");}
    finally{setSaving(false);}
  };
  const restoreQueue=async()=>{
    setSaving(true);
    try{
      const queue=await recovery(recoveryScope);
      const {files,details,pending,category,status,description,tags}=await queue.restore();
      if(!files.length){discardSaved();toast.success("All saved files were confirmed.");return;}
      setSelectedFiles(files);setPendingDocumentUploads(pending);
      setFileCategories(category);setFileStatuses(status);setFileDescriptions(description);setFileTags(tags);
      setUploadScope(details.scope);setUploadClient(details.client);setUploadMatter(details.matter);
      setUploadFolderId(details.folderId);setUploadFolder(details.category);
      setUploadDescription(details.description);setUploadTags(details.tags);
      setSaved(queue);setShowUpload(true);setQueueIndex(0);
    }catch{toast.error("The saved queue is missing, damaged or expired. Check your library before filing again.");}
    finally{setSaving(false);}
  };

  const getDocumentFolders = useServerFn(getFirmDocumentFolders);
  const previewRequest = useRef<AbortController | null>(null);
  const closePreview = useCallback(() => {
    previewRequest.current?.abort();
    setPreviewingVersionId('');
    setPreviewedDocument(null);
  }, []);
  useEffect(() => {
    closePreview();
    return () => previewRequest.current?.abort();
  }, [firmId, selectedDoc?.id, closePreview]);
  const previewDocumentVersion = async (versionId: string) => {
    if (!selectedDoc) return;
    closePreview();
    const request = new AbortController();
    previewRequest.current = request;
    setPreviewingVersionId(versionId);
    try {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]);
      const result = await previewDocumentVersionUrl({ data: { firmId, versionId }, signal });
      signal.throwIfAborted();
      void queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', selectedDoc.id] });
      const file = await readDocumentPreview(result, signal);
      signal.throwIfAborted();
      setPreviewedDocument({ documentId: selectedDoc.id, versionId, file, name: result.name });
    } catch {
      if (!request.signal.aborted) toast.error('Preview blocked. Check your access and the stored file before retrying.');
    } finally {
      if (!request.signal.aborted) setPreviewingVersionId('');
    }
  };

  const uploadNewDocumentVersion = async (file: File) => {
    if (!selectedDoc) return;
    setVersionUploadPending(true);
    const pendingKey = selectedDoc.id + ':' + revisionKey(file);
    const existing = pendingVersionUploads[pendingKey];
    let versionId = existing?.versionId ?? '';
    try {
      if (!existing) await validateNewUpload(file);
      const createdVersion = existing ? null : await createDocumentVersion({ data: {
        firmId, documentId: selectedDoc.id, fileName: file.name, fileSize: file.size,
      } });
      const version = existing
        ? { id: existing.versionId, storage_path: existing.storagePath, mime_type: existing.mimeType }
        : createdVersion;
      if (!version) throw new Error('The new version record could not be created.');
      versionId = version.id;
      if (!existing) {
        setPendingVersionUploads(current => ({
          ...current,
          [pendingKey]: {
            documentId: selectedDoc.id, fileName: file.name, fileSize: file.size,
            lastModified: file.lastModified, versionId: version.id,
            storagePath: version.storage_path, mimeType: version.mime_type ?? 'application/octet-stream',
          },
        }));
      }
      const contentSha256 = await uploadLegalDocument(file, version.storage_path, version.mime_type ?? 'application/octet-stream');
      await recordFirmDocumentVersionChecksum({ data: { firmId, versionId, contentSha256 } });
      await checkForContentDuplicates(contentSha256, selectedDoc.id);
      const { quarantine } = await finalizeDocumentVersion({ data: { firmId, versionId } });
      setPendingVersionUploads(current => { const next = { ...current }; delete next[pendingKey]; return next; });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-versions', selectedDoc.id] });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', selectedDoc.id] });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
      const notice = releaseNotice(quarantine);
      if (notice) toast.warning(notice);
      else toast.success('New document version uploaded.');
    } catch (error) {
      if (!(error instanceof ResumableUploadPausedError)) {
        if (versionId) {
          try { await failDocumentVersion({ data: { firmId, versionId } }); } catch { /* preserve upload error */ }
          setPendingVersionUploads(current => { const next = { ...current }; delete next[pendingKey]; return next; });
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', selectedDoc.id] });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-versions', selectedDoc.id] });
      toast.error(error instanceof Error ? error.message : 'The new version could not be uploaded.');
    } finally {
      setVersionUploadPending(false);
      if (versionFileInput) versionFileInput.value = '';
    }
  };
  const checkRelease = async (versionId: string) => {
    if (!selectedDoc || versionUploadPending) return;
    setVersionUploadPending(true);
    try {
      const { quarantine } = await finalizeDocumentVersion({ data: { firmId, versionId } });
      const notice = releaseNotice(quarantine);
      if (notice) toast.warning(notice);
      else toast.success('Version released to the library.');
    } catch {
      toast.error('Release could not be confirmed. Refresh the version history and check your access.');
    } finally {
      setVersionUploadPending(false);
      await Promise.all(['document-versions','document-activity','documents-library'].map(key =>
        queryClient.invalidateQueries({queryKey:['firm',firmId,key]})));
    }
  };
  const resumeExistingDocumentVersion = async (file: File, versionId: string) => {
    if (!selectedDoc) return;
    const version = documentVersions.find(item => item.id === versionId);
    if (!version || !version.can_resume || !version.storage_path) {
      const input = resumeVersionInputs.current[versionId];
      if (input) input.value = '';
      toast.error('This upload is no longer available to resume.');
      return;
    }
    if (file.name !== version.original_filename || file.size !== version.file_size) {
      const input = resumeVersionInputs.current[versionId];
      if (input) input.value = '';
      toast.error('Choose the original file with the same filename and size to resume this upload.');
      return;
    }
    setVersionUploadPending(true);
    try {
      const contentSha256 = await uploadLegalDocument(file, version.storage_path, version.mime_type ?? 'application/octet-stream', (uploaded, total) => {
        const percent = total > 0 ? Math.floor((uploaded / total) * 100) : 0;
        setVersionUploadProgress('Resuming ' + file.name + ': ' + percent + '%');
      });
      await recordFirmDocumentVersionChecksum({ data: { firmId, versionId, contentSha256 } });
      await checkForContentDuplicates(contentSha256, selectedDoc.id);
      const { quarantine } = await finalizeDocumentVersion({ data: { firmId, versionId } });
      setVersionUploadProgress('');
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-versions', selectedDoc.id] });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', selectedDoc.id] });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
      const notice = releaseNotice(quarantine);
      if (notice) toast.warning(notice);
      else toast.success('Document upload resumed and completed.');
    } catch (error) {
      if (!(error instanceof ResumableUploadPausedError)) {
        try { await failDocumentVersion({ data: { firmId, versionId } }); } catch { /* preserve the upload error */ }
        setVersionUploadProgress('');
      }
      toast.error(error instanceof Error ? error.message : 'The document upload could not be resumed.');
    } finally {
      setVersionUploadPending(false);
      const input = resumeVersionInputs.current[versionId];
      if (input) input.value = '';
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-versions', selectedDoc.id] });
    }
  };
  const cleanupVersionMutation = useMutation({
    mutationFn: (versionId: string) => cleanupDocumentVersion({ data: { firmId, versionId } }),
    onSuccess: async () => {
      if (selectedDoc) {
        await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-versions', selectedDoc.id] });
        await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', selectedDoc.id] });
      }
      toast.success('Failed upload cleanup completed.');
    },
    onError: error => toast.error(error.message),
  });
  const activeDownload = useRef<AbortController | null>(null);
  useEffect(() => () => {
    activeDownload.current?.abort();
  }, [firmId, selectedDoc?.id]);
  const downloadDocumentMutation = useMutation({
    mutationFn: async (versionId: string | undefined) => {
      if (!selectedDoc || activeDownload.current) return;
      const controller = new AbortController();
      activeDownload.current = controller;
      try {
        const ticket = versionId
          ? await downloadDocumentVersionUrl({ data: { firmId, versionId } })
          : await createDocumentDownloadUrl({ data: { firmId, documentId: selectedDoc.id } });
        controller.signal.throwIfAborted();
        void queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', selectedDoc.id] });
        await saveDocumentDownload(ticket, controller.signal);
        if (ticket.contentSha256 === null) toast.warning('No upload fingerprint was recorded for this version. Contents could not be compared.');
        else toast.success('Download matches the recorded upload fingerprint.');
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      } finally {
        activeDownload.current = null;
      }
    },
    onError: error => toast.error(error.message),
  });
  const [filingCount,setFilingCount]=useState(0);
  const [pausing,setPausing]=useState(false);
  // On account changes let already submitted requests settle, but send no new batch.
  useEffect(()=>()=>{pauseQueue.current=true;},[]);
  const uploadDocumentsMutation = useMutation({
    mutationFn: async () => {
      const sendQueue=async()=>{
      let uploaded=0, awaiting=0, blocked=0;
      pauseQueue.current=false; setPausing(false); setFilingCount(0);
      const total = selectedFiles.length;
      const {completed,failures}=await fileBatches(selectedFiles,async file=>{
          setUploadProgress('Preparing ' + file.name);
          const queueKey = fileQueueKey(file);
          const destination=JSON.stringify([firmId,uploadScope,uploadFolderId,uploadClient,uploadMatter,fileCategories[queueKey]??uploadFolder,fileStatuses[queueKey]??'received',fileDescriptions[queueKey]??uploadDescription,fileTags[queueKey]??uploadTags]);
          if (pendingDocumentUploads[queueKey] && pendingDocumentUploads[queueKey].destination!==destination) throw Error('Filing details changed. Restore the original selection before resuming this file.');
          if (!pendingDocumentUploads[queueKey]) await validateNewUpload(file);
          await saved?.start(file,pendingDocumentUploads[queueKey]);
          const record = pendingDocumentUploads[queueKey] ?? await createDocumentUpload({ data: {
            firmId,
            name: file.name,
            category: fileCategories[queueKey] ?? uploadFolder,
            status: fileStatuses[queueKey] ?? 'received',
            clientId: uploadScope === 'general' ? '' : uploadClient,
            matterId: uploadScope === 'matter' ? uploadMatter : '',
            folderId: uploadFolderId,
            fileSize: file.size,
            description: (fileDescriptions[queueKey] ?? uploadDescription).trim(),
            tags: parseDocumentTags(fileTags[queueKey] ?? uploadTags),
          } });
          if (!record?.storage_path || !record.id || !record.mime_type || !record.version_id) {
            throw new Error('The secure upload record could not be prepared.');
          }
          const validatedRecord = {
            id: record.id,
            storage_path: record.storage_path,
            mime_type: record.mime_type,
            version_id: record.version_id,
          };
          if (!pendingDocumentUploads[queueKey]) {
            await saved?.mark(file,{...validatedRecord,destination});
            setPendingDocumentUploads(current => ({ ...current, [queueKey]: {...validatedRecord,destination} }));
          }
          let contentSha256 = pendingDocumentUploads[queueKey]?.digest ?? '';
          if(!contentSha256){
          try {
            contentSha256 = await uploadLegalDocument(file, validatedRecord.storage_path, validatedRecord.mime_type, (uploadedBytes, totalBytes) => {
              const percent = totalBytes > 0 ? Math.floor((uploadedBytes / totalBytes) * 100) : 0;
              setUploadProgress('Uploading ' + file.name + ': ' + percent + '%');
            });
          } catch (uploadError) {
            if (!(uploadError instanceof ResumableUploadPausedError) && !saved) {
              try { await failDocumentVersion({ data: { firmId, versionId: validatedRecord.version_id } }); } catch { /* retain original upload error */ }
              try { await markDocumentUploadFailed({ data: { firmId, documentId: validatedRecord.id } }); } catch { /* retain original upload error */ }
              setPendingDocumentUploads(current => { const next = { ...current }; delete next[queueKey]; return next; });
            }
            throw uploadError;
          }
          await saved?.mark(file,{...validatedRecord,destination,digest:contentSha256});
          setPendingDocumentUploads(current=>({...current,[queueKey]:{...validatedRecord,destination,digest:contentSha256}}));
          }
          await confirmFiling(contentSha256,async()=>{
            await recordFirmDocumentVersionChecksum({ data: { firmId, versionId: validatedRecord.version_id, contentSha256 } });
            await checkForContentDuplicates(contentSha256, validatedRecord.id);
            const { quarantine } = await finalizeDocumentVersion({ data: { firmId, versionId: validatedRecord.version_id } });
            if (quarantine === 'pending') awaiting++;
            if (quarantine === 'blocked') blocked++;
          },async()=>{
            const {data,error}=await supabase.from('document_versions').select('status,content_sha256')
              .eq('firm_id',firmId).eq('document_id',validatedRecord.id).eq('id',validatedRecord.version_id).maybeSingle();
            if(error) return null;
            return data;
          });
          await saved?.mark(file,"done");
          setPendingDocumentUploads(current => { const next = { ...current }; delete next[queueKey]; return next; });
          setFilingCount(uploaded+1);
          setUploadProgress(++uploaded + ' of ' + total + ' uploaded');
      },()=>pauseQueue.current);
      setSelectedFiles(current=>current.filter(f=>!completed.has(f)));
      setQueueIndex(0);
      if (awaiting || blocked) toast.warning(
        awaiting+' awaiting a security scan, '+blocked+' blocked. Check release in version history.');
      const failure=failures[0];
      if(failure)throw Error(formatDocumentUploadFailure(failure.file.name,completed.size,total,failure.error instanceof Error?failure.error.message:'Upload interrupted')+(failures.length>1?' Failed files: '+failures.length:''));
      return {count:completed.size,paused:completed.size<total,held:awaiting+blocked};
      };
      if(!saved)return sendQueue();
      return navigator.locks.request('legalos-filing-'+saved.id,{ifAvailable:true},lock=>{
        if(!lock)throw Error('This queue is already running in another tab.');
        return sendQueue();
      });
    },
    onSuccess: async ({count,paused,held}) => {
      setUploadProgress('');
      if(paused){
        toast.success(count+' uploaded. Remaining files are queued in this tab.');
        await queryClient.invalidateQueries({queryKey:['firm',firmId,'documents-library']});
        return;
      }
      if(saved)discardSaved();
      setPendingDocumentUploads({});
      setFileCategories({});
      setFileStatuses({});
      setShowUpload(false);
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
      if (selectedDoc) await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', selectedDoc.id] });
      if (!held) toast.success(count + ' document' + (count === 1 ? '' : 's') + ' uploaded to private storage.');
    },
    onError: async error => {
      setUploadProgress('');
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
      toast.error(error.message);
    },
  });
  const updateDocumentMutation = useMutation({
    mutationFn: () => updateDocument({ data: { firmId, documentId: selectedDoc?.id ?? '', name: editDocumentName, category: editDocumentCategory, description: editDocumentDescription, tags: parseDocumentTags(editDocumentTags), status: editDocumentStatus, matterId: editDocumentMatter, clientId: editDocumentClient, folderId: editDocumentFolderId } }),
    onSuccess: async (updated) => {
      if (!updated) return;
      setSelectedDoc(updated as Doc);
      setEditingDocument(false);
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-activity', updated.id] });
    },
  });

  const toggleDocumentColumn = (key: DocumentColumnKey) => setVisibleDocumentColumns(current => ({ ...current, [key]: !current[key] }));
  const resetDocumentColumns = () => setVisibleDocumentColumns(defaultDocumentColumns);
  const getDocumentById = useServerFn(getFirmDocumentById);
  const getDocumentPage = useServerFn(getFirmDocumentPage);
  const getDocumentLibraryPreferences = useServerFn(getFirmDocumentLibraryPreferences);
  const saveDocumentLibraryPreferences = useServerFn(saveFirmDocumentLibraryPreferences);
  const documentLibraryPreferencesQuery = useQuery({
    queryKey: ['firm', firmId, 'document-library-preferences'],
    queryFn: () => getDocumentLibraryPreferences({ data: { firmId } }),
    enabled: !!firmId,
  });
  const saveDocumentLibraryPreferencesMutation = useMutation({
    mutationFn: (value: {
      columns: Record<DocumentColumnKey, boolean>;
      viewMode: 'list' | 'grid';
      density: 'comfortable' | 'compact';
      expandedFolderIds: string[];
    }) => saveDocumentLibraryPreferences({ data: { firmId, value } }),
    onError: (error) => toast.error(error.message || 'Document library preferences could not be saved.'),
  });
  const getDocumentSavedViews = useServerFn(getFirmDocumentSavedViews);
  const saveDocumentSavedView = useServerFn(saveFirmDocumentSavedView);
  const deleteDocumentSavedView = useServerFn(deleteFirmDocumentSavedView);
  const importDocumentSavedViews = useServerFn(importFirmDocumentSavedViews);
  const legacySavedViewsImportStarted = useRef('');
  const savedDocumentViewsQuery = useQuery({
    queryKey: ['firm', firmId, 'document-saved-views'],
    queryFn: () => getDocumentSavedViews({ data: { firmId } }),
    enabled: !!firmId,
  });
  const savedDocumentViews: SavedDocumentView[] = savedDocumentViewsQuery.data ?? [];
  useEffect(() => {
    if (!firmId || !documentLibraryPreferencesQuery.isSuccess || documentPreferencesLoadedFirmId === firmId) return;
    const saved = documentLibraryPreferencesQuery.data;
    if (saved) {
      setVisibleDocumentColumns(saved.columns);
      setDocumentViewMode(saved.viewMode);
      setDocumentDensity(saved.density);
      setExpandedPersistentFolderIds(saved.expandedFolderIds);
    } else {
      try {
        const rawDisplay = window.localStorage.getItem(`legalos:document-display:v1:${firmId}`);
        const parsedDisplay = rawDisplay ? JSON.parse(rawDisplay) : {};
        const legacyColumns = !rawDisplay ? window.localStorage.getItem('legalos:document-columns:v1') : null;
        const columns = parsedDisplay.columns ?? (legacyColumns ? JSON.parse(legacyColumns) : {});
        setVisibleDocumentColumns(Object.fromEntries(documentColumnOptions.map(option => [
          option.key,
          typeof columns[option.key] === 'boolean' ? columns[option.key] : defaultDocumentColumns[option.key],
        ])) as Record<DocumentColumnKey, boolean>);
        setDocumentViewMode(parsedDisplay.viewMode === 'grid' ? 'grid' : 'list');
        setDocumentDensity(parsedDisplay.density === 'compact' ? 'compact' : 'comfortable');
      } catch {
        setVisibleDocumentColumns(defaultDocumentColumns);
        setDocumentViewMode('list');
        setDocumentDensity('comfortable');
      }
      try {
        const rawFolders = window.localStorage.getItem(`legalos:document-folder-tree:v1:${firmId}`);
        const parsedFolders = rawFolders ? JSON.parse(rawFolders) : [];
        setExpandedPersistentFolderIds(Array.isArray(parsedFolders) ? parsedFolders.filter((id): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) : []);
      } catch {
        setExpandedPersistentFolderIds([]);
      }
    }
    setDocumentPreferencesLoadedFirmId(firmId);
  }, [firmId, documentLibraryPreferencesQuery.isSuccess, documentLibraryPreferencesQuery.data, documentPreferencesLoadedFirmId]);

  const savePreferences = saveDocumentLibraryPreferencesMutation.mutate;
  useEffect(() => {
    if (!firmId || documentPreferencesLoadedFirmId !== firmId) return;
    const timeout = window.setTimeout(() => {
      savePreferences({
        columns: visibleDocumentColumns,
        viewMode: documentViewMode,
        density: documentDensity,
        expandedFolderIds: expandedPersistentFolderIds,
      });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [savePreferences, firmId, documentPreferencesLoadedFirmId, visibleDocumentColumns, documentViewMode, documentDensity, expandedPersistentFolderIds]);

  useEffect(() => {
    if (!firmId || !savedDocumentViewsQuery.isSuccess || savedDocumentViews.length > 0 || legacySavedViewsImportStarted.current === firmId) return;
    legacySavedViewsImportStarted.current = firmId;
    let parsed: unknown;
    try {
      const raw = window.localStorage.getItem(getSavedDocumentViewStorageKey(firmId));
      if (!raw) return;
      parsed = JSON.parse(raw);
    } catch { return; }
    if (!Array.isArray(parsed)) return;
    const imported = parsed.flatMap((candidate): Array<{ name: string; filters: SavedDocumentViewFilters }> => {
      if (!candidate || typeof candidate !== 'object') return [];
      const view = candidate as { name?: unknown; filters?: unknown };
      if (typeof view.name !== 'string' || !view.name.trim() || !view.filters || typeof view.filters !== 'object') return [];
      const filters = view.filters as Record<string, unknown>;
      const quickViews: DocumentQuickView[] = ['all','review','final','archived','uncategorised','no-matter','needs-filing','unfiled','missing-client','orphaned-matter','no-file'];
      const dateRanges: DocumentDateRange[] = ['all','7','30','90'];
      const filingScopes: SavedDocumentViewFilters['filingScope'][] = ['all','unlinked','client','matter'];
      if (typeof filters['search'] !== 'string' || typeof filters['folder'] !== 'string' ||
        typeof filters['clientFilter'] !== 'string' || typeof filters['matterFilter'] !== 'string' ||
        typeof filters['statusFilter'] !== 'string' || typeof filters['categoryFilter'] !== 'string' ||
        typeof filters['sortBy'] !== 'string' || !quickViews.includes(filters['quickView'] as DocumentQuickView) ||
        typeof filters['recentOnly'] !== 'boolean' || !dateRanges.includes(filters['dateRange'] as DocumentDateRange) ||
        !filingScopes.includes(filters['filingScope'] as SavedDocumentViewFilters['filingScope'])) return [];
      return [{
        name: view.name.trim().slice(0, 80),
        filters: {
          search: filters['search'], folder: filters['folder'],
          folderId: typeof filters['folderId'] === 'string' ? filters['folderId'] : '',
          clientFilter: filters['clientFilter'], matterFilter: filters['matterFilter'],
          statusFilter: filters['statusFilter'], categoryFilter: filters['categoryFilter'],
          sortBy: filters['sortBy'], quickView: filters['quickView'] as DocumentQuickView,
          recentOnly: filters['recentOnly'], dateRange: filters['dateRange'] as DocumentDateRange,
          filingScope: filters['filingScope'] as SavedDocumentViewFilters['filingScope'],
        },
      }];
    });
    const unique = imported.filter((view, index) =>
      imported.findIndex(candidate => candidate.name.toLowerCase() === view.name.toLowerCase()) === index);
    if (!unique.length) return;
    void importDocumentSavedViews({ data: { firmId, views: unique } }).then(async count => {
      if (count > 0) {
        window.localStorage.removeItem(getSavedDocumentViewStorageKey(firmId));
        await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-saved-views'] });
        toast.success(`Imported ${count} existing saved document view${count === 1 ? '' : 's'} to your account.`);
      }
    }).catch(() => {
      legacySavedViewsImportStarted.current = '';
      toast.error('Your existing browser-saved document views could not be imported yet. They have been kept on this device.');
    });
  }, [firmId, savedDocumentViewsQuery.isSuccess, savedDocumentViews.length, importDocumentSavedViews, queryClient]);

  const saveDocumentSavedViewMutation = useMutation({
    mutationFn: (view: SavedDocumentView) => saveDocumentSavedView({ data: { firmId, ...view } }),
    onSuccess: async (view) => {
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-saved-views'] });
      setActiveSavedViewId(view.id);
      setNewSavedDocumentViewName('');
      setShowSaveDocumentView(false);
      toast.success('Saved document view synced to your account.');
    },
    onError: (error) => toast.error(error.message || 'The saved view could not be saved.'),
  });
  const deleteDocumentSavedViewMutation = useMutation({
    mutationFn: (viewId: string) => deleteDocumentSavedView({ data: { firmId, viewId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-saved-views'] });
      setActiveSavedViewId('');
      toast.success('Saved view deleted.');
    },
    onError: (error) => toast.error(error.message || 'The saved view could not be deleted.'),
  });
  const foldersQuery = useQuery({ queryKey: ['firm', firmId, 'document-folders'], queryFn: () => getDocumentFolders({ data: { firmId } }), enabled: !!firmId });
  const documentVersionsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'document-versions', selectedDoc?.id],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => getDocumentVersions({ data: { firmId, documentId: selectedDoc?.id ?? '', beforeVersionNumber: pageParam ?? undefined, limit: 50 } }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: !!firmId && !!selectedDoc?.id,
  });
  const documentActivityQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'document-activity', selectedDoc?.id],
    initialPageParam: null as { createdAt: string; id: string } | null,
    queryFn: ({ pageParam }) => getDocumentActivity({ data: { firmId, documentId: selectedDoc?.id ?? '', before: pageParam ?? undefined, limit: 50 } }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: !!firmId && !!selectedDoc?.id,
  });
  const registerFilter = {
    quickView, filingScope, folderId: selectedFolderId, status: statusFilter,
    category: categoryFilter, categoryGroup: folder, clientId: clientFilter,
    matterId: matterFilter === 'all' ? '' : matterFilter,
    days: registerDays(recentOnly, dateRange),
  };
  const docsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'documents-library', documentSearchQuery, registerFilter],
    initialPageParam: null as { createdAt: string; id: string } | null,
    queryFn: ({ pageParam }) => getDocumentPage({ data: { firmId, before: pageParam ?? undefined, limit: 100, search: documentSearchQuery || undefined, filters: registerFilter } }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: !!firmId,
  });
  const clientsQuery = useInfiniteQuery({ queryKey: ['firm', firmId, 'documents-clients'], initialPageParam: 0, queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'clients', offset: pageParam, limit: 100 } }), getNextPageParam: (lastPage, pages) => lastPage.length === 100 ? pages.length * 100 : undefined, enabled: !!firmId });
  const mattersQuery = useInfiniteQuery({ queryKey: ['firm', firmId, 'documents-matters'], initialPageParam: 0, queryFn: ({ pageParam }) => get({ data: { firmId, kind: 'matters', offset: pageParam, limit: 100 } }), getNextPageParam: (lastPage, pages) => lastPage.length === 100 ? pages.length * 100 : undefined, enabled: !!firmId });
  const documentVersions = documentVersionsQuery.data?.pages.flatMap(page => page.records) ?? [];
  const documentActivity = documentActivityQuery.data?.pages.flatMap(page => page.records) ?? [];
  const docs = useMemo(() => (docsQuery.data?.pages.flatMap(page => page.records) ?? []) as Doc[], [docsQuery.data]);
  const documentFolders = useMemo(() => (foldersQuery.data ?? []) as DocumentFolder[], [foldersQuery.data]);
  const folderPathById = useMemo(() => buildDocumentFolderPathMap(documentFolders), [documentFolders]);
  const libraryCounts = docsQuery.data?.pages[0]?.libraryCounts;
  const categoryTotals = useMemo(() => categoryCounts(libraryCounts?.categories), [libraryCounts]);
  const folderDocumentCounts = useMemo(() => countDocumentsInFolderTrees(documentFolders,
    libraryCounts?.folders
      ? Object.entries(libraryCounts.folders).map(([folder_id, count]) => ({ folder_id, count }))
      : docs), [documentFolders, libraryCounts, docs]);
  const matters = useMemo(() => (mattersQuery.data?.pages.flatMap(page => page) ?? []) as Matter[], [mattersQuery.data]);
  const selectedIds = new Set(selectedDocumentIds);
  const selectedDocumentsForBulk = docs.filter(document => selectedIds.has(document.id));
  const targetMatter = matters.find(matter => matter.id === bulkMatter);
  const destinations = selectedDocumentsForBulk.map(document => bulkDestination(document, bulk, targetMatter));
  const bulkCompatibleFolders = documentFolders.filter(target => destinations.length > 0 && destinations.every(({ clientId, matterId }) =>
    target.scope === 'firm' ? !clientId && !matterId :
      target.scope === 'client' ? target.client_id === clientId && !matterId :
      target.matter_id === matterId
  ));
  const bulkUpdateMutation = useMutation({
    mutationFn: async () => {
      const selected = selectedDocumentsForBulk;
      if (bulkMatter && bulkMatter !== initialBulk.matter && !targetMatter) throw new Error('Select an available matter.');
      if (bulkFolder && bulkFolder !== initialBulk.folder && !bulkCompatibleFolders.some(item => item.id === bulkFolder))
        throw new Error('Choose a folder compatible with every selected document.');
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
          ...bulkDestination(document, bulk, targetMatter),
        } }))));
      }
      return {
        succeededIds: outcomes.flatMap((outcome, index) => { const document = selected[index]; return outcome.status === 'fulfilled' && document ? [document.id] : []; }),
        failedCount: outcomes.filter(outcome => outcome.status === 'rejected').length,
      };
    },
    onSuccess: async result => {
      setSelectedDocumentIds(ids => ids.filter(id => !result.succeededIds.includes(id)));
      if (!result.failedCount) { setBulk(initialBulk); }
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'documents-library'] });
      if (result.failedCount) toast.warning(`${result.succeededIds.length} updated; ${result.failedCount} could not be updated.`);
      else toast.success(`${result.succeededIds.length} document records updated.`);
    },
    onError: error => toast.error(error.message),
  });
  const totalDocuments = docsQuery.data?.pages[0]?.total ?? 0;
  const renameFolderMutation = useMutation({
    mutationFn: () => renameDocumentFolder({ data: { firmId, folderId: renamingFolderId, name: renamedFolderName } }),
    onSuccess: async () => { setRenamingFolderId(''); setRenamedFolderName(''); await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-folders'] }); toast.success('Folder renamed.'); },
    onError: error => toast.error(error.message),
  });
  const deleteFolderMutation = useMutation({
    mutationFn: (folderId: string) => deleteDocumentFolder({ data: { firmId, folderId } }),
    onSuccess: async deleted => {
      if (!deleted) return;
      if (selectedFolderId === deleted.id) setSelectedFolderId('');
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-folders'] });
      toast.success('Empty folder deleted.');
    },
    onError: error => toast.error(error.message),
  });
  const moveFolderMutation = useMutation({
    mutationFn: () => moveDocumentFolder({ data: { firmId, folderId: renamingFolderId, parentId: moveFolderParentId } }),
    onSuccess: async updated => {
      if (!updated) return;
      setRenamingFolderId('');
      setMoveFolderParentId('');
      if (updated.parent_id) setExpandedPersistentFolderIds(current => current.includes(updated.parent_id!) ? current : [...current, updated.parent_id!]);
      selectPersistentFolder(updated.id);
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-folders'] });
      toast.success('Folder moved.');
    },
    onError: error => toast.error(error.message),
  });
  const createFolderMutation = useMutation({
    mutationFn: () => {
      const parent = documentFolders.find(item => item.id === selectedFolderId);
      const scope = parent?.scope ?? (matterFilter !== 'all' ? 'matter' as const : clientFilter !== 'all' && clientFilter !== 'unassigned' ? 'client' as const : 'firm' as const);
      const clientId = parent?.client_id ?? (scope === 'client' ? clientFilter : scope === 'matter' ? getMatter(matterFilter)?.client_id ?? '' : '');
      const matterId = parent?.matter_id ?? (scope === 'matter' ? matterFilter : '');
      return createDocumentFolder({ data: { firmId, name: newFolderName, scope, clientId, matterId, parentId: selectedFolderId || '' } });
    },
    onSuccess: async created => { setNewFolderName(''); setShowCreateFolder(false); if (created?.id) { if (selectedFolderId) setExpandedPersistentFolderIds(current => current.includes(selectedFolderId) ? current : [...current, selectedFolderId]); setSelectedFolderId(created.id); } await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-folders'] }); toast.success('Folder created.'); },
    onError: error => toast.error(error.message),
  });
  const clients = useMemo(() => (clientsQuery.data?.pages.flatMap(page => page) ?? []) as Client[], [clientsQuery.data]);
  useEffect(() => {
    if (!firmId || searchRequest?.destination !== 'documents') return;
    let cancelled = false;
    const loading = toast.loading('Opening document…');
    void getDocumentById({ data: { firmId, documentId: searchRequest.id } }).then(match => {
      if (cancelled) return;
      setEditingDocument(false);
      setSelectedDocumentIds([]);
      setPreviewedDocument(null);
      setSelectedDoc(match);
    }).catch(error => {
      if (!cancelled) toast.error(error instanceof Error ? error.message : 'Could not open the document.');
    }).finally(() => {
      if (!cancelled) clearSearchRequest();
    });
    return () => {
      cancelled = true;
      toast.dismiss(loading);
    };
  }, [firmId, searchRequest, getDocumentById, clearSearchRequest]);
  const categories = [...new Set([
    ...Object.keys(libraryCounts?.categories ?? {}).filter(label => label !== 'Uncategorised'),
    ...(categoryFilter === 'all' ? [] : [categoryFilter]),
    ...docs.map(doc => doc.category?.trim()).filter((value): value is string => !!value),
  ])].sort();
  const categoryFolders = uniqueDocumentCategories(categories, folders);
  const configuredDefaultCategory = documentDefaultsQuery.data?.defaultDocumentCategory?.trim() ?? '';
  const configuredFolderTemplate = (documentDefaultsQuery.data?.folderTemplate ?? '').split(/\r?\n/).map(item => item.trim()).filter(Boolean);
  const createMatterFolderStructureMutation = useMutation({
    mutationFn: async () => {
      const matter = matters.find(item => item.id === matterFilter);
      if (!matter) throw new Error('Select a matter before applying its folder template.');
      const templateNames = [...new Set((documentDefaultsQuery.data?.folderTemplate ?? '').split(/\r?\n/).map(name => name.trim()).filter(Boolean))];
      if (!templateNames.length) throw new Error('Add one or more folders to the Default matter folder structure in Settings first.');
      const existingNames = new Set(documentFolders.filter(folder => folder.scope === 'matter' && folder.matter_id === matter.id && !folder.parent_id).map(folder => folder.name.trim().toLocaleLowerCase()));
      let created = 0;
      for (const name of templateNames) {
        if (existingNames.has(name.toLocaleLowerCase())) continue;
        await createDocumentFolder({ data: { firmId, name, scope: 'matter', clientId: matter.client_id ?? '', matterId: matter.id, parentId: '' } });
        created += 1;
      }
      return { created, total: templateNames.length };
    },
    onSuccess: async result => {
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-folders'] });
      toast.success(result.created ? 'Created ' + result.created + ' missing matter folder' + (result.created === 1 ? '' : 's') + '.' : 'All folders in this matter template already exist.');
    },
    onError: async error => {
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'document-folders'] });
      toast.error((error instanceof Error ? error.message : 'The matter folder structure could not be completed.') + ' Retry to create any remaining folders; existing folders will be preserved.');
    },
  });
  const allFolders = [...new Set([...folders, ...categoryFolders, ...(configuredDefaultCategory ? [configuredDefaultCategory] : [])])];
  const folderGroups = [{ name: 'Client work', items: ['Client documents', 'Correspondence'] }, { name: 'Legal work', items: ['Court documents', 'Drafts', 'Evidence'] }, { name: 'Administration', items: ['Financial', 'Identification', 'Other'] }, ...(categoryFolders.length ? [{ name: 'Other categories', items: categoryFolders }] : [])];
  const matterIndex = useMemo(() => new Map(matters.map(item => [item.id, item])), [matters]);
  const clientIndex = useMemo(() => new Map(clients.map(item => [item.id, item])), [clients]);
  const mattersByClient = useMemo(() => {
    const groups = new Map<string, Matter[]>();
    for (const matter of matters) {
      if (!matter.client_id) continue;
      const group = groups.get(matter.client_id) ?? [];
      group.push(matter);
      groups.set(matter.client_id, group);
    }
    return groups;
  }, [matters]);
  const getMatter = useCallback((id: string | null) => id ? matterIndex.get(id) : undefined, [matterIndex]);
  const getClient = useCallback((doc: Doc) => clientIndex.get(doc.client_id ?? doc.matter_client_id ?? getMatter(doc.matter_id)?.client_id ?? ''), [clientIndex, getMatter]);
  const activeFolder = documentFolders.find(item => item.id === selectedFolderId);
  const activeFolderBreadcrumbs = useMemo(() => activeFolder ? getDocumentFolderBreadcrumbs(documentFolders, activeFolder.id) : [], [documentFolders, activeFolder]);
  const getFolderPath = (folderId: string) => folderPathById.get(folderId) ?? '';
  const selectedFolderDescendantIds = useMemo(() => selectedFolderId ? getDocumentFolderDescendantIds(documentFolders, selectedFolderId) : new Set<string>(), [documentFolders, selectedFolderId]);
  // Counts derived from the infinite-query pages are only authoritative once the
  // full, unfiltered library has loaded. Never display a partial count as a total.
  const documentCountsComplete = !documentSearchQuery && !docsQuery.isPending && !docsQuery.hasNextPage && !docsQuery.isError && (!libraryCounts || docs.length === libraryCounts.all);
  const folderDocumentCount = (folderId: string) => documentCountsComplete || libraryCounts?.folders ? folderDocumentCounts.get(folderId) ?? 0 : null;
  const folderDeleteTitle = (folderId: string) => {
    const count = folderDocumentCount(folderId);
    if (count === null) return 'Document count is still loading; the server will verify before deletion';
    return count > 0 || documentFolders.some(candidate => candidate.parent_id === folderId)
      ? 'Move documents and subfolders out before deleting'
      : 'Delete empty folder';
  };
  const folderHasDocuments = (folderId: string) => {
    const count = folderDocumentCount(folderId);
    return count !== null && count > 0;
  };
  const selectedMatterClientId = matterFilter !== 'all' ? matters.find(item => item.id === matterFilter)?.client_id ?? null : null;
  const availableFolders = useMemo(() => documentFolders.filter(item => (item.scope === 'firm' && clientFilter === 'all' && matterFilter === 'all') || (item.scope === 'client' && item.client_id === (matterFilter !== 'all' ? selectedMatterClientId : clientFilter)) || (item.scope === 'matter' && item.matter_id === matterFilter)).sort((a,b) => (folderPathById.get(a.id) ?? '').localeCompare(folderPathById.get(b.id) ?? '')), [documentFolders, clientFilter, matterFilter, selectedMatterClientId, folderPathById]);
  const availableFolderParentIds = useMemo(() => new Set(availableFolders.flatMap(item => item.parent_id ? [item.parent_id] : [])), [availableFolders]);
  const visiblePersistentFolderIds = useMemo(() => getVisibleDocumentFolderIds(availableFolders, expandedPersistentFolderIds), [availableFolders, expandedPersistentFolderIds]);
  const visiblePersistentFolders = useMemo(() => availableFolders.filter(item => visiblePersistentFolderIds.has(item.id)), [availableFolders, visiblePersistentFolderIds]);
  const compatibleFolderParents = (folderId: string) => getCompatibleDocumentFolderParents(availableFolders, folderId);
  const uploadDestinationFolders = documentFolders.filter(item => (uploadScope === 'general' && item.scope === 'firm') || (uploadScope === 'client' && item.scope === 'client' && item.client_id === uploadClient) || (uploadScope === 'matter' && item.scope === 'matter' && item.matter_id === uploadMatter));
  const statuses = [...new Set(docs.map(doc => doc.status).filter(Boolean))].sort();
  const visibleMatters = clientFilter !== 'all' && clientFilter !== 'unassigned'
    ? matters.filter(matter => matter.client_id === clientFilter)
    : matters;
  const sidebarClients = clients.filter(client => (clientStatusFilter === 'all' || client.status === clientStatusFilter) && client.name.toLowerCase().includes(clientSearch.trim().toLowerCase()));
  const sidebarMatters = matters.filter(matter => [matter.title, matter.reference ?? '', clientIndex.get(matter.client_id ?? '')?.name ?? ''].join(' ').toLowerCase().includes(matterSearch.trim().toLowerCase()));
  const getClientMatters = (clientId: string) => mattersByClient.get(clientId) ?? [];
  const uploadClients = clients.filter(client => client.name.toLowerCase().includes(uploadClientSearch.trim().toLowerCase()));
  const needsMatterRelationshipReview = quickView === 'missing-client' || quickView === 'orphaned-matter';
  const documentIntegrityReviewComplete = !!libraryCounts || (!docsQuery.isPending && !docsQuery.hasNextPage && !docsQuery.isError);
  const hasMatterIntegrityMetadata = docsQuery.data?.pages.every(page => page.matterIntegrityMetadataAvailable) ?? false;
  const matterRelationshipReviewComplete = documentIntegrityReviewComplete && (hasMatterIntegrityMetadata || (!mattersQuery.isPending && !mattersQuery.hasNextPage && !mattersQuery.isError));
  const relationshipReviewComplete = needsMatterRelationshipReview ? matterRelationshipReviewComplete : documentIntegrityReviewComplete;
  const searchPending = search.trim() !== documentSearchQuery;
  const visible = useMemo(() => {
    if (searchPending) return [];
    // Server pages are already filtered against all authorised rows. Rechecking
    // against partial local picker data can discard valid results.
    const filtered = libraryCounts ? [...docs] : docs.filter(doc => {
      const matter = getMatter(doc.matter_id);
      // search_firm_documents already matched related names across all pages.
      // Unloaded relationship pickers must not hide those matches.
      const matchesFolder = (folder === 'All documents' || getFolder(doc).toLowerCase() === folder.toLowerCase()) && (!selectedFolderId || doc.folder_id === selectedFolderId || selectedFolderDescendantIds.has(doc.folder_id ?? ''));
      const matchesMatter = matterFilter === 'all' || doc.matter_id === matterFilter;
      const matchesStatus = statusFilter === 'all' || doc.status === statusFilter;
      const matchesCategory = categoryFilter === 'all' || doc.category === categoryFilter;
      const hasServerMatterMetadata = typeof doc.matter_exists === 'boolean';
      const matterClientId = hasServerMatterMetadata ? doc.matter_client_id ?? null : relationshipReviewComplete ? matter?.client_id ?? null : '__pending__';
      const matchesClient = clientFilter === 'all' || (clientFilter === 'unassigned' ? !doc.client_id : (doc.client_id ?? doc.matter_client_id ?? matter?.client_id) === clientFilter);
      const matterExists = hasServerMatterMetadata ? doc.matter_exists : relationshipReviewComplete ? !!matter : undefined;
      const matchesQuickView = matchesDocumentQuickView(doc.status, quickView, doc.category, doc.matter_id, matterClientId, matterExists, doc.folder_id, doc.current_version_id);
      const matchesDate = matchesDocumentDateRange(doc.created_at, dateRange);
      const matchesRecent = !recentOnly || matchesDocumentDateRange(doc.created_at, '30');
      const matchesScope = filingScope === 'all' || (filingScope === 'unlinked' ? !doc.matter_id : filingScope === 'matter' ? !!doc.matter_id : !!doc.client_id && !doc.matter_id);
      return matchesFolder && matchesClient && matchesMatter && matchesStatus && matchesCategory && matchesQuickView && matchesDate && matchesRecent && matchesScope;
    });
    return filtered.sort((a, b) => {
      if (sortBy === 'oldest') return compareDocumentDates(a.created_at, b.created_at, 'asc');
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'client') return (getClient(a)?.name ?? 'General firm filing').localeCompare(getClient(b)?.name ?? 'General firm filing') || a.name.localeCompare(b.name);
      if (sortBy === 'matter') return (getMatter(a.matter_id)?.title ?? 'No matter linked').localeCompare(getMatter(b.matter_id)?.title ?? 'No matter linked') || a.name.localeCompare(b.name);
      if (sortBy === 'category') return getFolder(a).localeCompare(getFolder(b)) || a.name.localeCompare(b.name);
      if (sortBy === 'status') return a.status.localeCompare(b.status) || a.name.localeCompare(b.name);
      if (sortBy === 'size') {
        if (a.file_size == null && b.file_size == null) return a.name.localeCompare(b.name);
        if (a.file_size == null) return 1;
        if (b.file_size == null) return -1;
        return a.file_size - b.file_size || a.name.localeCompare(b.name);
      }
      return compareDocumentDates(a.created_at, b.created_at, 'desc');
    });
  }, [docs, libraryCounts, getClient, getMatter, selectedFolderDescendantIds, relationshipReviewComplete, searchPending, folder, selectedFolderId, clientFilter, matterFilter, statusFilter, categoryFilter, sortBy, quickView, recentOnly, dateRange, filingScope]);
  const page = paginateItems(visible, documentPage, documentPageSize);
  const pageDocumentIds = page.items.map(document => document.id);
  const allPageSelected = pageDocumentIds.length > 0 && pageDocumentIds.every(id => selectedIds.has(id));
  const allVisibleSelected = visible.length > 0 && visible.every(document => selectedIds.has(document.id));
  const toggleVisibleSelection = (checked: boolean) => setSelectedDocumentIds(current => checked
    ? [...new Set([...current, ...visible.map(document => document.id)])]
    : current.filter(id => !visible.some(document => document.id === id)));
  const togglePageSelection = (checked: boolean) => setSelectedDocumentIds(current => checked ? [...new Set([...current, ...pageDocumentIds])] : current.filter(id => !pageDocumentIds.includes(id)));
  const toggleDocumentSelection = (id: string, checked: boolean) => setSelectedDocumentIds(current => checked ? [...new Set([...current, id])] : current.filter(item => item !== id));
  const duplicateFiles = filingPage.files.flatMap(file => {
    if (uploadScope === 'matter' && !uploadMatter) return [];
    const matches = findPotentialDocumentDuplicates(docs, {
      name: file.name,
      category: fileCategories[fileQueueKey(file)] ?? uploadFolder,
      client_id: uploadScope === 'general' ? null : uploadClient || null,
      matter_id: uploadScope === 'matter' ? uploadMatter : null,
    });
    return matches.length ? [{ file, matches }] : [];
  });
  const quickViewCounts = libraryCounts ?? getDocumentQuickViewCounts(docs.map(doc => {
    const matter = getMatter(doc.matter_id);
    const hasServerMatterMetadata = typeof doc.matter_exists === 'boolean';
    return {
      ...doc,
      matter_client_id: hasServerMatterMetadata ? doc.matter_client_id ?? null : matterRelationshipReviewComplete ? matter?.client_id ?? null : '__pending__',
      matter_exists: hasServerMatterMetadata ? doc.matter_exists : matterRelationshipReviewComplete ? !!matter : undefined,
    };
  }));
  useEffect(() => { setDocumentPage(1); setSelectedDocumentIds([]); setBulk(initialBulk); }, [search, folder, selectedFolderId, clientFilter, matterFilter, statusFilter, categoryFilter, sortBy, quickView, recentOnly, dateRange, filingScope, documentPageSize]);
  useEffect(() => {
    const matter = matters.find(item => item.id === matterFilter);
    if (matter?.client_id) setExpandedClientIds(current => current.includes(matter.client_id!) ? current : [...current, matter.client_id!]);
  }, [matterFilter, matters]);
  const busy = searchPending || docsQuery.isPending || clientsQuery.isPending || mattersQuery.isPending || foldersQuery.isPending;
  const hasInitialLibraryError = Boolean(
    (!docsQuery.data && docsQuery.error) ||
    (!clientsQuery.data && clientsQuery.error) ||
    (!mattersQuery.data && mattersQuery.error) ||
    (!foldersQuery.data && foldersQuery.error)
  );
  const hasLibraryPageError = Boolean(
    docsQuery.isFetchNextPageError || clientsQuery.isFetchNextPageError || mattersQuery.isFetchNextPageError ||
    (docsQuery.isError && docsQuery.data) || (clientsQuery.isError && clientsQuery.data) ||
    (mattersQuery.isError && mattersQuery.data) || (foldersQuery.isError && foldersQuery.data)
  );
  const initialLibraryErrorMessage = (!docsQuery.data ? docsQuery.error?.message : undefined) ||
    (!clientsQuery.data ? clientsQuery.error?.message : undefined) ||
    (!mattersQuery.data ? mattersQuery.error?.message : undefined) ||
    (!foldersQuery.data ? foldersQuery.error?.message : undefined);
  const retryLibraryLoads = () => {
    if (docsQuery.isFetchNextPageError) void docsQuery.fetchNextPage();
    else if (docsQuery.isError) void docsQuery.refetch();
    if (clientsQuery.isFetchNextPageError) void clientsQuery.fetchNextPage();
    else if (clientsQuery.isError) void clientsQuery.refetch();
    if (mattersQuery.isFetchNextPageError) void mattersQuery.fetchNextPage();
    else if (mattersQuery.isError) void mattersQuery.refetch();
    if (foldersQuery.isError) void foldersQuery.refetch();
  };
  const clearFilters = () => { setSearch(''); setFolder('All documents'); setSelectedFolderId(''); setClientFilter('all'); setMatterFilter('all'); setStatusFilter('all'); setCategoryFilter('all'); setQuickView('all'); setRecentOnly(false); setDateRange('all'); setFilingScope('all'); };
  const currentSavedViewFilters: SavedDocumentViewFilters = { search, folder, folderId: selectedFolderId, clientFilter, matterFilter, statusFilter, categoryFilter, sortBy, quickView, recentOnly, dateRange, filingScope };
  const activeSavedView = savedDocumentViews.find(view => view.id === activeSavedViewId);
  const activeSavedViewModified = !!activeSavedView && JSON.stringify(activeSavedView.filters) !== JSON.stringify(currentSavedViewFilters);
  const applySavedDocumentView = (viewId: string) => {
    const view = savedDocumentViews.find(item => item.id === viewId);
    setActiveSavedViewId(view?.id ?? '');
    if (!view) return;
    setSearch(view.filters['search']); setFolder(view.filters['folder']); setSelectedFolderId(view.filters['folderId'] ?? '');
    setClientFilter(view.filters['clientFilter']); setMatterFilter(view.filters['matterFilter']);
    setStatusFilter(view.filters['statusFilter']); setCategoryFilter(view.filters['categoryFilter']);
    setSortBy(view.filters['sortBy']); setQuickView(view.filters['quickView']);
    setRecentOnly(view.filters['recentOnly']); setDateRange(view.filters['dateRange']);
    setFilingScope(view.filters['filingScope']); setSelectedDocumentIds([]);
  };
  const saveCurrentDocumentView = () => {
    const name = newSavedDocumentViewName.trim();
    if (!name) return;
    const existing = savedDocumentViews.find(view => view.name.toLowerCase() === name.toLowerCase());
    saveDocumentSavedViewMutation.mutate({
      id: existing?.id ?? crypto.randomUUID(),
      name,
      filters: currentSavedViewFilters,
      updatedAt: new Date().toISOString(),
    });
  };
  const updateActiveDocumentView = () => {
    if (!activeSavedView) return;
    saveDocumentSavedViewMutation.mutate({
      ...activeSavedView,
      filters: currentSavedViewFilters,
      updatedAt: new Date().toISOString(),
    });
  };
  const deleteActiveDocumentView = () => {
    if (!activeSavedView) return;
    deleteDocumentSavedViewMutation.mutate(activeSavedView.id);
  };
  const resetLibraryFilters = () => { setSearch(''); setFolder('All documents'); setSelectedFolderId(''); setClientFilter('all'); setMatterFilter('all'); setStatusFilter('all'); setCategoryFilter('all'); setQuickView('all'); setRecentOnly(false); setDateRange('all'); setFilingScope('all'); };
  const selectLibraryView = (view: DocumentQuickView) => { resetLibraryFilters(); setQuickView(view); };
  const selectRecentDocuments = () => { resetLibraryFilters(); setSortBy('newest'); setRecentOnly(true); };
  const selectNoMatterDocuments = () => { resetLibraryFilters(); setFilingScope('unlinked'); };
  const selectClientWorkspace = (clientId: string) => { resetLibraryFilters(); setSelectedFolderId(''); setClientFilter(clientId); setExpandedClientIds(current => current.includes(clientId) ? current : [...current, clientId]); };
  const selectMatterWorkspace = (matter: Matter) => { resetLibraryFilters(); setSelectedFolderId(''); setClientFilter(matter.client_id ?? 'all'); setMatterFilter(matter.id); };
  const selectCategoryView = (category: string) => { resetLibraryFilters(); setSelectedFolderId(''); setFolder(category); };
  const selectPersistentFolder = (folderId: string) => {
    const target = documentFolders.find(item => item.id === folderId);
    if (target?.scope === 'firm') { setClientFilter('all'); setMatterFilter('all'); }
    else if (target?.scope === 'client') { setClientFilter(target.client_id ?? 'all'); setMatterFilter('all'); }
    else if (target?.scope === 'matter') { setClientFilter(target.client_id ?? 'all'); setMatterFilter(target.matter_id ?? 'all'); }
    const ancestorIds = getDocumentFolderBreadcrumbs(documentFolders, folderId).slice(0, -1).map(item => item.id);
    if (ancestorIds.length) setExpandedPersistentFolderIds(current => [...new Set([...current, ...ancestorIds])]);
    setSearch(''); setFolder('All documents'); setSelectedFolderId(folderId); setStatusFilter('all'); setCategoryFilter('all'); setQuickView('all'); setRecentOnly(false); setDateRange('all'); setFilingScope('all');
  };
  const loadAllRelationshipRecords = useCallback(async (includeMatters: boolean) => {
    setRelationshipReviewLoading(true);
    setRelationshipReviewError('');
    try {
      if (includeMatters && !hasMatterIntegrityMetadata) {
        let hasMoreMatters = mattersQuery.hasNextPage;
        if (mattersQuery.isError) {
          const refreshed = await mattersQuery.refetch();
          if (refreshed.isError) throw refreshed.error ?? new Error('The matter directory could not be refreshed.');
          const lastPage = refreshed.data?.pages[refreshed.data.pages.length - 1];
          hasMoreMatters = !!lastPage && lastPage.length === 100;
        }
        if (hasMoreMatters) {
          let result = await mattersQuery.fetchNextPage();
          while (result.hasNextPage && !result.isError) result = await mattersQuery.fetchNextPage();
          if (result.isError) throw result.error ?? new Error('The full matter directory could not be loaded.');
        }
      }
      let hasMoreDocuments = docsQuery.hasNextPage;
      if (docsQuery.isError) {
        const refreshed = await docsQuery.refetch();
        if (refreshed.isError) throw refreshed.error ?? new Error('The document register could not be refreshed.');
        const lastPage = refreshed.data?.pages[refreshed.data.pages.length - 1];
        hasMoreDocuments = !!lastPage?.nextCursor;
      }
      if (hasMoreDocuments) {
        let result = await docsQuery.fetchNextPage();
        while (result.hasNextPage && !result.isError) result = await docsQuery.fetchNextPage();
        if (result.isError) throw result.error ?? new Error('The complete document register could not be loaded.');
      }
    } catch (error) {
      setRelationshipReviewError(error instanceof Error ? error.message : 'The full document integrity review could not be completed.');
    } finally {
      setRelationshipReviewLoading(false);
    }
  }, [docsQuery, mattersQuery, hasMatterIntegrityMetadata]);
  useEffect(() => {
    const isRelationshipReview = quickView === 'missing-client' || quickView === 'orphaned-matter' || quickView === 'no-file';
    if (!isRelationshipReview) {
      if (relationshipReviewRequestedFor) setRelationshipReviewRequestedFor('');
      if (relationshipReviewError) setRelationshipReviewError('');
      return;
    }
    const reviewKey = needsMatterRelationshipReview ? 'matter-relationships' : 'document-files';
    if (docsQuery.isError || relationshipReviewComplete || relationshipReviewRequestedFor === reviewKey || relationshipReviewLoading || docsQuery.isPending || (needsMatterRelationshipReview && mattersQuery.isPending) || docsQuery.isFetchingNextPage || (needsMatterRelationshipReview && mattersQuery.isFetchingNextPage)) return;
    setRelationshipReviewRequestedFor(reviewKey);
    void loadAllRelationshipRecords(needsMatterRelationshipReview);
  }, [docsQuery.isError, loadAllRelationshipRecords, quickView, needsMatterRelationshipReview, relationshipReviewComplete, relationshipReviewRequestedFor, relationshipReviewLoading, relationshipReviewError, docsQuery.isPending, mattersQuery.isPending, docsQuery.isFetchingNextPage, mattersQuery.isFetchingNextPage]);
  const openUpload = () => {
    if(recoverable&&!saved){void restoreQueue();return;}
    if(selectedFiles.length){setShowUpload(true);return;}
    const destinationScope = activeFolder?.scope ?? (matterFilter !== 'all' ? 'matter' : clientFilter !== 'all' && clientFilter !== 'unassigned' ? 'client' : 'firm');
    const destinationClientId = activeFolder?.client_id ?? (destinationScope === 'client' ? clientFilter : destinationScope === 'matter' ? getMatter(matterFilter)?.client_id ?? '' : '');
    const destinationMatterId = activeFolder?.matter_id ?? (destinationScope === 'matter' ? matterFilter : '');
    setQueueIndex(0);
    setSelectedFiles([]);
    setUploadProgress('');
    setUploadFolderId(activeFolder?.id ?? '');
    setFileCategories({});
    setFileStatuses({});
    setIsDropActive(false);
    setUploadScope(destinationScope === 'firm' ? 'general' : destinationScope);
    setUploadFolder(configuredDefaultCategory || 'Other');
    setUploadClient(destinationClientId);
    setUploadMatter(destinationMatterId);
    setUploadDescription('');
    setUploadTags('');
    setUploadClientSearch('');
    setShowUpload(true);
  };
  const addFilesToQueue = (files: FileList | File[]) => {
    if(uploadDocumentsMutation.isPending||saving||saved)return;
    const seen = new Set(selectedFiles.map(fileQueueKey));
    const additions = Array.from(files).filter(file => {
      const key = fileQueueKey(file);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!additions.length) return;
    setSelectedFiles(current => [...new Set([...current,...additions])]);
    setFileCategories(current => ({ ...current, ...Object.fromEntries(additions.map(file => [fileQueueKey(file), current[fileQueueKey(file)] ?? uploadFolder])) }));
    setFileStatuses(current => ({ ...current, ...Object.fromEntries(additions.map(file => [fileQueueKey(file), current[fileQueueKey(file)] ?? 'received'])) }));
  };
  const {queueTotalBytes,queueCategorySummary,queueStatusSummary,zeroByteFiles,repeatedQueueNames}=useMemo(()=>{
  const queueTotalBytes = selectedFiles.reduce((total, file) => total + file.size, 0);
  const queueCategorySummary = countDocumentQueueValues(selectedFiles.map(file => fileCategories[fileQueueKey(file)] ?? uploadFolder));
  const queueStatusSummary = countDocumentQueueValues(selectedFiles.map(file => fileStatuses[fileQueueKey(file)] ?? 'received'));
  const zeroByteFiles = selectedFiles.filter(file => file.size === 0);
  const duplicateQueueNames = selectedFiles.reduce((groups, file) => {
    const key = file.name.trim().toLocaleLowerCase();
    const group=groups.get(key); if(group)group.push(file);else groups.set(key,[file]);
    return groups;
  }, new Map<string, File[]>());
  const repeatedQueueNames = [...duplicateQueueNames.values()].filter(group => group.length > 1);
  return {queueTotalBytes,queueCategorySummary,queueStatusSummary,zeroByteFiles,repeatedQueueNames};
  },[selectedFiles,fileCategories,fileStatuses,uploadFolder]);
  const selectedMatter = selectedDoc ? getMatter(selectedDoc.matter_id) : undefined;
  const selectedClient = selectedDoc ? getClient(selectedDoc) : undefined;
  const currentFile = documentVersions.find(version => version.is_current && version.status === 'available');
  const previewedVersion = previewedDocument ? documentVersions.find(version => version.id === previewedDocument.versionId) : undefined;
  useEffect(() => {
    if (previewedDocument && (documentVersionsQuery.isError || previewedVersion?.status !== 'available')) closePreview();
  }, [previewedDocument, previewedVersion?.status, documentVersionsQuery.isError, closePreview]);
  const relatedMatterDocuments = selectedDoc?.matter_id
    ? docs.filter(document => document.id !== selectedDoc.id && document.matter_id === selectedDoc.matter_id)
      .sort((a, b) => compareDocumentDates(a.created_at, b.created_at, 'desc'))
    : [];
  // A restored destination may be outside the first register page. Re-read it
  // under this session rather than trusting the local copy or paging the register.
  const restoredDestination=useQuery({
    queryKey:['firm',firmId,userId,'filing-destination',saved?.id,uploadClient,uploadMatter,uploadScope],
    enabled:!!saved && showUpload && uploadScope!=='general',gcTime:0,retry:false,
    queryFn:async({signal})=>{
      const client=await supabase.from('clients').select('id,name,status').eq('firm_id',firmId).eq('id',uploadClient).abortSignal(signal).maybeSingle();
      if(client.error||!client.data)throw Error('Client unavailable');
      if(uploadScope!=='matter')return {client:client.data,matter:null};
      const matter=await supabase.from('matters').select('id,title,client_id,reference').eq('firm_id',firmId).eq('id',uploadMatter).eq('client_id',uploadClient).abortSignal(signal).maybeSingle();
      if(matter.error||!matter.data)throw Error('Matter unavailable');
      return {client:client.data,matter:matter.data};
    },
  });
  const selectedUploadClient = saved ? restoredDestination.data?.client : clients.find(client => client.id === uploadClient);
  const selectedUploadFolder = documentFolders.find(item => item.id === uploadFolderId);
  const selectedUploadMatter = saved ? restoredDestination.data?.matter : matters.find(matter => matter.id === uploadMatter && matter.client_id === uploadClient);
  const filingDestinationReady = uploadScope === 'general' || ((!saved||(!restoredDestination.isFetching&&!restoredDestination.isError))&&!!selectedUploadClient && (uploadScope !== 'matter' || !!selectedUploadMatter));
  const activeMatter = matterFilter !== 'all' ? getMatter(matterFilter) : undefined;
  const activeClientContext = activeMatter
    ? clients.find(client => client.id === activeMatter.client_id)
    : clientFilter !== 'all' && clientFilter !== 'unassigned' ? clients.find(client => client.id === clientFilter) : undefined;
  const activeClientMatterCount = activeClientContext ? matters.filter(matter => matter.client_id === activeClientContext.id).length : 0;
  const activeContextDocumentCount = activeMatter
    ? docs.filter(doc => doc.matter_id === activeMatter.id).length
    : activeClientContext ? docs.filter(doc => getClient(doc)?.id === activeClientContext.id).length : 0;
  const exportFilingManifest = () => {
    if (!selectedFiles.length || !filingDestinationReady) return;
    const scopeLabel = uploadScope === 'general' ? 'General' : uploadScope === 'client' ? 'Client' : 'Matter';
    const csv = buildDocumentFilingManifestCsv(selectedFiles.map(file => ({
      fileName: file.name,
      fileSize: file.size,
      lastModified: Number.isFinite(file.lastModified) && file.lastModified > 0 ? new Date(file.lastModified).toISOString() : '',
      filingScope: scopeLabel,
      folder: selectedUploadFolder ? getFolderPath(selectedUploadFolder.id) : '',
      client: uploadScope === 'general' ? '' : selectedUploadClient?.name ?? '',
      matter: uploadScope === 'matter' ? selectedUploadMatter?.reference ? selectedUploadMatter.reference + ' · ' + selectedUploadMatter.title : selectedUploadMatter?.title ?? '' : '',
      category: fileCategories[fileQueueKey(file)] ?? uploadFolder,
      status: fileStatuses[fileQueueKey(file)] ?? 'received',
      description: (fileDescriptions[fileQueueKey(file)] ?? uploadDescription).trim(),
      tags: (fileTags[fileQueueKey(file)] ?? uploadTags).trim(),
    })));
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'legalos-filing-manifest-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    toast.success('Filing manifest downloaded. No files were uploaded.');
  };
  const exportRequest = { firmId, filters: registerFilter, search: documentSearchQuery, sortBy, expected: totalDocuments };
  const exportDocuments = () => {
    const csv = buildDocumentCsv(visible.map(doc => {
      const matter = getMatter(doc.matter_id);
      const client = getClient(doc);
      return {
        name: doc.name,
        description: doc.description ?? '',
        tags: (doc.tags ?? []).join(', '),
        folder: doc.folder_id ? getFolderPath(doc.folder_id) : '',
        category: getFolder(doc),
        status: pretty(doc.status),
        client: client?.name ?? '',
        matter: matter?.title ?? '',
        matterReference: matter?.reference ?? '',
        fileSize: doc.file_size == null ? '' : String(doc.file_size),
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
    if (saving || (!showUpload && !selectedDoc)) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !uploadDocumentsMutation.isPending) {
        setShowUpload(false);
        setSelectedDoc(null); setPreviewedDocument(null);
        setEditingDocument(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showUpload, selectedDoc, uploadDocumentsMutation.isPending,saving]);
  useBlocker({
    enableBeforeUnload: !saved && selectedFiles.length > 0,
    shouldBlockFn: () => {
      if(saving)return true;
      if (!selectedFiles.length || (saved && !uploadDocumentsMutation.isPending)) return false;
      if (uploadDocumentsMutation.isPending) {
        toast.info("Pause filing and wait for active files to finish before leaving.");
        return true;
      }
      return !window.confirm("Leave Documents and discard this tab’s remaining filing queue? Files already uploaded will stay in the library.");
    },
  });
  if (!firm) return <FirmOnboarding />;
  return <div className={`documents-centre ${documentDensity === 'compact' ? 'document-density-compact' : ''}`}>
    <PageHeading eyebrow="DOCUMENT MANAGEMENT" title="Document centre">
      {recoverable&&!saved && <><Button disabled={saving} onClick={restoreQueue}>{saving?'Restoring…':'Restore filing queue'}</Button><Button variant="outline" disabled={saving} onClick={()=>{if(window.confirm('Discard the saved queue from this tab?'))discardSaved();}}>Discard saved queue</Button></>}
      <Button size="sm" disabled={saving||(recoverable&&!saved)} onClick={openUpload}><UploadCloud size={15}/> Upload documents</Button>
    </PageHeading>
    <details className="storage-guidance">
      <summary><ShieldCheck size={14}/> Private storage · Setup verification required before using real files</summary>
      <p>Verify that all document-storage migrations, the private bucket and access policies are configured in Supabase before uploading real client files.</p>
    </details>
    {selectedDocumentIds.length > 0 && <div className="documents-bulk-toolbar">
      <div className="documents-bulk-summary"><strong>{selectedDocumentIds.length} selected</strong><span>Bulk changes apply to selected loaded records. Unchanged fields are preserved.</span></div>
      <div className="documents-bulk-controls">
        <select className="select-field" aria-label="Bulk filing category" disabled={bulkUpdateMutation.isPending} value={bulkCategory} onChange={event => setBulk({ ...bulk, category: event.target.value })}>
          <option value="__unchanged__">Keep category</option><option value="">Remove category</option>{categories.map(category => <option key={category} value={category}>{pretty(category)}</option>)}
        </select>
        <select className="select-field" aria-label="Bulk document status" disabled={bulkUpdateMutation.isPending} value={bulkStatus} onChange={event => setBulk({ ...bulk, status: event.target.value })}>
          <option value="__unchanged__">Keep status</option>{['draft','received','reviewed','final','archived'].map(status => <option key={status} value={status}>{pretty(status)}</option>)}
        </select>
        <select className="select-field" aria-label="Bulk client association" disabled={bulkUpdateMutation.isPending} value={bulkClient} onChange={event => { setBulk({ ...bulk, client: event.target.value, folder: initialBulk.folder, matter: initialBulk.matter }); }}>
          <option value="__unchanged__">Keep client</option><option value="">Unlink client</option>{clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
        </select>
        <select className="select-field" aria-label="Bulk filing folder" disabled={bulkUpdateMutation.isPending} value={bulkFolder} onChange={event => setBulk({ ...bulk, folder: event.target.value })}><option value="__unchanged__">Keep folder</option><option value="">Remove folder</option>{bulkCompatibleFolders.map(item => <option key={item.id} value={item.id}>{getFolderPath(item.id)}</option>)}</select>
        <select className="select-field" aria-label="Bulk matter association" disabled={bulkUpdateMutation.isPending} value={bulkMatter} onChange={event => setBulk({ ...bulk, matter: event.target.value, folder: initialBulk.folder })}>
          <option value="__unchanged__">Keep matter</option><option value="">Unlink matter</option>{matters.filter(matter => bulkClient === '__unchanged__' || matter.client_id === bulkClient).map(matter => <option key={matter.id} value={matter.id}>{matter.reference || matter.title}</option>)}
        </select>
        <Button size="sm" disabled={bulkUpdateMutation.isPending || (bulkCategory === '__unchanged__' && bulkStatus === '__unchanged__' && bulkMatter === '__unchanged__' && bulkClient === '__unchanged__' && bulkFolder === '__unchanged__')} onClick={() => bulkUpdateMutation.mutate()}>{bulkUpdateMutation.isPending ? 'Applying…' : 'Apply changes'}</Button>
        <Button size="sm" variant="ghost" disabled={bulkUpdateMutation.isPending} onClick={() => { setSelectedDocumentIds([]); setBulk(initialBulk); }}>Clear selection</Button>
      </div>
    </div>}
    {(quickView === 'missing-client' || quickView === 'orphaned-matter') && !docsQuery.isPending && !docsQuery.isError && !relationshipReviewComplete ? <div className="notice-band document-cap-notice" role={mattersQuery.isError || docsQuery.isError ? 'alert' : 'status'}><ShieldCheck size={15}/><span>{mattersQuery.isError || docsQuery.isError ? 'The relationship review could not load every matter and document record.' : 'Loading all matter and document records to complete the relationship review.'}</span>{(mattersQuery.isError || docsQuery.isError) && <Button size="sm" variant="outline" onClick={() => { setRelationshipReviewRequestedFor('matter-relationships'); void loadAllRelationshipRecords(true); }}>Retry</Button>}</div> : (docsQuery.hasNextPage || clientsQuery.hasNextPage || mattersQuery.hasNextPage) && <div className="notice-band document-cap-notice"><ShieldCheck size={15}/><span>Older document, client and matter records are available to load below. Search, filters and filing selectors include records loaded so far.</span></div>}
    <div className="register-browse" role="group" aria-label="Browse documents">
      {['Library', 'Clients', 'Matters', 'Folders', 'Categories', 'Record checks'].map(section =>
        <button key={section} aria-expanded={browse === section} aria-controls="filing-browser"
          onClick={() => setBrowse(browse === section ? null : section)}>
          {section}<ChevronDown size={13}/>
        </button>)}
      <button onClick={() => { resetLibraryFilters(); setBrowse(null); }}>All documents</button>
    </div>
    <div className="documents-layout" data-browsing={!!browse}>
      <aside id="filing-browser" aria-label="Document navigation" className="documents-sidebar" hidden={!browse}>
        {browse === "Library" && <div><div className="documents-side-title">LIBRARY</div>
        <button className={folder === 'All documents' && quickView === 'all' && filingScope === 'all' && clientFilter === 'all' && matterFilter === 'all' && !recentOnly && statusFilter === 'all' && categoryFilter === 'all' && dateRange === 'all' && !search ? 'document-folder active' : 'document-folder'} aria-pressed={folder === 'All documents' && quickView === 'all' && filingScope === 'all' && clientFilter === 'all' && matterFilter === 'all' && !recentOnly && statusFilter === 'all' && categoryFilter === 'all' && dateRange === 'all' && !search} onClick={resetLibraryFilters}><FolderOpen size={16}/> All documents <span>{libraryCounts?.all ?? (documentCountsComplete ? totalDocuments : '…')}</span></button>
        <button className={recentOnly ? 'document-folder active' : 'document-folder'} aria-pressed={recentOnly} onClick={selectRecentDocuments}><History size={15}/> Recently added <span>{libraryCounts?.recent ?? (documentCountsComplete ? docs.filter(doc => matchesDocumentDateRange(doc.created_at, '30')).length : '…')}</span></button>
        <button className={quickView === 'unfiled' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'unfiled'} onClick={() => selectLibraryView('unfiled')}><Folder size={15}/> No folder assigned <span>{libraryCounts || documentCountsComplete ? quickViewCounts.unfiled : '…'}</span></button>
        <button className={quickView === 'needs-filing' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'needs-filing'} onClick={() => selectLibraryView('needs-filing')}><Archive size={15}/> Needs filing <span>{libraryCounts || documentCountsComplete ? quickViewCounts.needsFiling : '…'}</span></button>
        <button className={quickView === 'review' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'review'} onClick={() => selectLibraryView('review')}><Eye size={15}/> Needs review <span>{libraryCounts || documentCountsComplete ? quickViewCounts.review : '…'}</span></button>
        <button className={quickView === 'final' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'final'} onClick={() => selectLibraryView('final')}><FileText size={15}/> Final <span>{libraryCounts || documentCountsComplete ? quickViewCounts.final : '…'}</span></button>
        <button className={quickView === 'archived' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'archived'} onClick={() => selectLibraryView('archived')}><Archive size={15}/> Archived <span>{libraryCounts || documentCountsComplete ? quickViewCounts.archived : '…'}</span></button>
        <button className={filingScope === 'unlinked' && clientFilter === 'all' ? 'document-folder active' : 'document-folder'} aria-pressed={filingScope === 'unlinked' && clientFilter === 'all'} onClick={selectNoMatterDocuments}><Folder size={15}/> No matter linked <span>{libraryCounts?.noMatter ?? (documentCountsComplete ? quickViewCounts.noMatter : '…')}</span></button>
         </div>}
        {browse === "Record checks" && <div><div className="documents-side-title documents-side-subtitle">RECORD CHECKS</div>
         {(quickView === 'missing-client' || quickView === 'orphaned-matter' || quickView === 'no-file') && !docsQuery.isPending && !docsQuery.isError && !relationshipReviewComplete && <div className="documents-client-empty" role={relationshipReviewError ? 'alert' : 'status'}>
           {relationshipReviewLoading ? <span>Checking all accessible {needsMatterRelationshipReview && !hasMatterIntegrityMetadata ? 'matters and documents' : 'documents and their matter links'}… {docs.length.toLocaleString('en-AU')} documents loaded so far.</span> : relationshipReviewError ? <><span>Integrity review could not finish: {relationshipReviewError}</span><Button size="sm" variant="outline" onClick={() => { setRelationshipReviewRequestedFor(needsMatterRelationshipReview ? 'matter-relationships' : 'document-files'); void loadAllRelationshipRecords(needsMatterRelationshipReview); }}>Retry review</Button></> : <span>Preparing the complete integrity review…</span>}
         </div>}
         <button className={quickView === 'uncategorised' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'uncategorised'} onClick={() => selectLibraryView('uncategorised')}><Tag size={15}/> Uncategorised <span>{libraryCounts || documentCountsComplete ? quickViewCounts.uncategorised : '…'}</span></button>
         <button className={quickView === 'no-file' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'no-file'} onClick={() => selectLibraryView('no-file')}><FileText size={15}/> No stored file <span>{documentIntegrityReviewComplete ? quickViewCounts.noFile : '…'}</span></button>
         <button className={quickView === 'missing-client' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'missing-client'} onClick={() => selectLibraryView('missing-client')}><UserRound size={15}/> Matter missing client <span>{matterRelationshipReviewComplete ? quickViewCounts.missingClient : '…'}</span></button>
         <button className={quickView === 'orphaned-matter' ? 'document-folder active' : 'document-folder'} aria-pressed={quickView === 'orphaned-matter'} onClick={() => selectLibraryView('orphaned-matter')}><BriefcaseBusiness size={15}/> Orphaned matter <span>{matterRelationshipReviewComplete ? quickViewCounts.orphanedMatter : '…'}</span></button>
        </div>}
        {browse === "Folders" && <div><div className="documents-side-title documents-side-subtitle">FOLDERS</div>
        <div className="document-folder-create-row"><Button size="sm" variant="outline" onClick={() => setShowCreateFolder(value => !value)}><FolderPlus size={13}/> New folder</Button>{matterFilter !== 'all' && configuredFolderTemplate.length > 0 && <Button size="sm" variant="outline" disabled={createMatterFolderStructureMutation.isPending || foldersQuery.isPending || foldersQuery.isError} onClick={() => createMatterFolderStructureMutation.mutate()}><FolderPlus size={13}/>{createMatterFolderStructureMutation.isPending ? 'Applying…' : 'Apply matter template'}</Button>}{availableFolderParentIds.size > 0 && <><Button size="sm" variant="ghost" onClick={() => setExpandedPersistentFolderIds([...availableFolderParentIds])}>Expand all</Button><Button size="sm" variant="ghost" onClick={() => setExpandedPersistentFolderIds([])}>Collapse all</Button></>}</div>
        {showCreateFolder && <form className="documents-client-controls" onSubmit={event => { event.preventDefault(); createFolderMutation.mutate(); }}><input className="field" aria-label="New folder name" placeholder="Folder name" maxLength={120} value={newFolderName} onChange={event => setNewFolderName(event.target.value)}/><Button size="sm" type="submit" disabled={!newFolderName.trim() || createFolderMutation.isPending}>{createFolderMutation.isPending ? 'Creating…' : 'Create'}</Button></form>}
        <button className={!selectedFolderId && folder === 'All documents' ? 'document-folder active' : 'document-folder'} aria-pressed={!selectedFolderId} onClick={() => { setSelectedFolderId(''); setFolder('All documents'); }}>All folders <span>{availableFolders.length}</span></button>
        {visiblePersistentFolders.map(item => <div className="document-client-tree-row" key={item.id}>{renamingFolderId === item.id ? <div className="documents-client-controls document-folder-actions"><form onSubmit={event => { event.preventDefault(); renameFolderMutation.mutate(); }}><input className="field" aria-label="Renamed folder" maxLength={120} value={renamedFolderName} onChange={event => setRenamedFolderName(event.target.value)}/><Button size="sm" type="submit" disabled={!renamedFolderName.trim() || renameFolderMutation.isPending}>Rename</Button></form><form onSubmit={event => { event.preventDefault(); moveFolderMutation.mutate(); }}><select className="select-field" aria-label="Move folder under" value={moveFolderParentId} onChange={event => setMoveFolderParentId(event.target.value)}><option value="">Root level</option>{compatibleFolderParents(item.id).map(candidate => <option key={candidate.id} value={candidate.id}>{getFolderPath(candidate.id)}</option>)}</select><Button size="sm" type="submit" disabled={moveFolderMutation.isPending}>Move</Button></form><Button size="sm" type="button" variant="ghost" onClick={() => setRenamingFolderId('')}>Cancel</Button></div> : <><>{documentFolders.some(candidate => candidate.parent_id === item.id && availableFolders.some(available => available.id === candidate.id)) ? <button type="button" className="document-client-expand" aria-label={(expandedPersistentFolderIds.includes(item.id) ? 'Collapse ' : 'Expand ') + item.name} aria-expanded={expandedPersistentFolderIds.includes(item.id)} title={expandedPersistentFolderIds.includes(item.id) ? 'Collapse subfolders' : 'Expand subfolders'} onClick={() => setExpandedPersistentFolderIds(current => current.includes(item.id) ? current.filter(id => id !== item.id) : [...current, item.id])}>{expandedPersistentFolderIds.includes(item.id) ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}</button> : <span className="document-client-expand-spacer"/>}<button key={item.id + '-select'} className={selectedFolderId === item.id ? 'document-folder active' : 'document-folder'} aria-pressed={selectedFolderId === item.id} style={{ paddingLeft: 10 + getFolderPath(item.id).split(' / ').length * 12 }} onClick={() => selectPersistentFolder(item.id)}><Folder size={14}/><span className="document-client-name">{item.name}</span><span>{folderDocumentCount(item.id) ?? '…'}</span></button></><button type="button" className="document-client-expand" aria-label={'Manage ' + item.name} title="Rename or move folder" onClick={() => { setRenamingFolderId(item.id); setRenamedFolderName(item.name); setMoveFolderParentId(item.parent_id ?? ''); }}><Pencil size={12}/></button><button type="button" className="document-client-expand" aria-label={'Delete empty folder ' + item.name} title={folderDeleteTitle(item.id)} disabled={folderHasDocuments(item.id) || documentFolders.some(candidate => candidate.parent_id === item.id) || deleteFolderMutation.isPending} onClick={() => { if (window.confirm('Delete the empty folder "' + item.name + '"?')) deleteFolderMutation.mutate(item.id); }}><Trash2 size={12}/></button></>}</div>)}
        {!availableFolders.length && <p className="documents-client-empty">No folders in this filing destination.</p>}
        </div>}
        {browse === "Categories" && <div><div className="documents-side-title documents-side-subtitle">CATEGORIES</div>
        {folderGroups.map(group => <div className="document-folder-group" key={group.name}><button className="document-folder-group-toggle" aria-expanded={expandedFolderGroups.includes(group.name)} onClick={() => setExpandedFolderGroups(current => current.includes(group.name) ? current.filter(name => name !== group.name) : [...current, group.name])}><span>{group.name}</span><ChevronDown size={14} className={expandedFolderGroups.includes(group.name) ? 'is-expanded' : ''}/></button>{expandedFolderGroups.includes(group.name) && group.items.map(item => <button key={item} className={folder === item ? 'document-folder active' : 'document-folder'} onClick={() => selectCategoryView(item)}><Folder size={15}/><span className="document-client-name">{item}</span><span>{categoryTotals ? categoryTotals.get(item.replaceAll('_',' ').toLowerCase()) ?? 0 : documentCountsComplete ? docs.filter(doc => getFolder(doc).toLowerCase() === item.toLowerCase()).length : '…'}</span></button>)}</div>) }
        </div>}
        {browse === "Clients" && <div><div className="documents-side-title client-folder-title">CLIENT FILES</div>
        <button className={clientFilter === 'all' && matterFilter === 'all' ? 'document-folder active' : 'document-folder'} aria-pressed={clientFilter === 'all' && matterFilter === 'all'} onClick={resetLibraryFilters}><UserRound size={15}/> All clients <span>{clients.length}</span></button>
        <div className="documents-client-controls"><input className="field" aria-label="Search clients" placeholder="Find a client…" value={clientSearch} onChange={event => setClientSearch(event.target.value)}/><select className="select-field" aria-label="Filter clients by status" value={clientStatusFilter} onChange={event => setClientStatusFilter(event.target.value)}><option value="all">Active & inactive</option><option value="active">Active only</option><option value="inactive">Inactive only</option></select></div>
        {sidebarClients.map(client => {
  const clientMatters = getClientMatters(client.id);
  const expanded = expandedClientIds.includes(client.id);
  return <div className="document-client-tree-node" key={client.id}>
    <div className="document-client-tree-row">
      <button className={clientFilter === client.id && matterFilter === 'all' ? 'document-folder active' : 'document-folder'} aria-pressed={clientFilter === client.id && matterFilter === 'all'} onClick={() => selectClientWorkspace(client.id)}>
        <UserRound size={15}/><span className="document-client-name"><span>{client.name}</span><small>{pretty(client.status)}</small></span>{documentCountsComplete && <span>{docs.filter(doc => getClient(doc)?.id === client.id).length}</span>}
      </button>
      <button type="button" className="document-client-expand" aria-label={expanded ? `Collapse matters for ${client.name}` : `Expand matters for ${client.name}`} aria-expanded={expanded} onClick={() => setExpandedClientIds(current => expanded ? current.filter(id => id !== client.id) : [...current, client.id])}>
        <ChevronDown size={13} className={expanded ? 'is-expanded' : ''}/>
      </button>
    </div>
    {expanded && <div className="document-client-matter-tree">
      {clientMatters.map(matter => <button key={matter.id} className={matterFilter === matter.id ? 'document-client-matter active' : 'document-client-matter'} aria-pressed={matterFilter === matter.id} onClick={() => selectMatterWorkspace(matter)}>
        <BriefcaseBusiness size={12}/><span><span>{matter.title}</span><small>{matter.reference || 'Matter'}</small></span>{documentCountsComplete && <span>{docs.filter(doc => doc.matter_id === matter.id).length}</span>}
      </button>)}
      {!clientMatters.length && <span className="document-client-no-matters">{mattersQuery.hasNextPage ? 'Load more matters to check this client' : 'No matters'}</span>}
    </div>}
  </div>;
})}
        {clientsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={clientsQuery.isFetchingNextPage} onClick={() => clientsQuery.fetchNextPage()}>{clientsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 clients'}</Button>}
        {!sidebarClients.length && <p className="documents-client-empty">No clients match this view.</p>}
        </div>}
        {browse === "Matters" && <div><div className="documents-side-title client-folder-title">MATTER FILES</div>
        <button className={matterFilter === 'all' && clientFilter === 'all' ? 'document-folder active' : 'document-folder'} onClick={resetLibraryFilters}><BriefcaseBusiness size={15}/> All matters <span>{matters.length}</span></button>
        <div className="documents-client-controls"><input className="field" aria-label="Search matters" placeholder="Find a matter or client…" value={matterSearch} onChange={event => setMatterSearch(event.target.value)}/></div>
        {sidebarMatters.map(matter => <button key={matter.id} className={matterFilter === matter.id ? 'document-folder active' : 'document-folder'} aria-pressed={matterFilter === matter.id} onClick={() => selectMatterWorkspace(matter)}><BriefcaseBusiness size={15}/><span className="document-client-name"><span>{matter.title}</span><small>{matter.reference || clientIndex.get(matter.client_id ?? '')?.name || 'No client linked'}</small></span>{documentCountsComplete && <span>{docs.filter(doc => doc.matter_id === matter.id).length}</span>}</button>)}
        {mattersQuery.hasNextPage && <Button size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 matters'}</Button>}
        {!sidebarMatters.length && <p className="documents-client-empty">No matters match this search.</p>}
        </div>}
       </aside>
      <section className="documents-main">
        <div className="documents-toolbar"><div aria-live="polite"><h2>{activeFolder?.name ?? (quickView !== 'all' ? pretty(quickView.replaceAll('-', ' ')) : filingScope === 'unlinked' ? 'No matter linked' : recentOnly ? 'Recently added' : matterFilter !== 'all' ? matters.find(item => item.id === matterFilter)?.title ?? folder : clientFilter !== 'all' && clientFilter !== 'unassigned' ? clients.find(item => item.id === clientFilter)?.name ?? folder : clientFilter === 'unassigned' ? 'No matter linked' : folder)}</h2><p>{activeFolder && <><span className="documents-folder-breadcrumbs" role="navigation" aria-label="Folder path">{activeFolderBreadcrumbs.map((crumb, index) => <span key={crumb.id}>{index > 0 && <span aria-hidden="true">›</span>}<button type="button" aria-current={index === activeFolderBreadcrumbs.length - 1 ? 'location' : undefined} onClick={() => selectPersistentFolder(crumb.id)}>{crumb.name}</button></span>)}</span><span aria-hidden="true"> · </span></>}{visible.length ? `Showing ${page.start}–${page.end} of ${visible.length} loaded · ${totalDocuments} ${libraryCounts ? 'matching records' : documentSearchQuery ? 'search results' : 'total firm records'}` : `0 of ${docs.length} loaded records`}</p></div><div className="documents-toolbar-actions"><div className="directory-search"><Search size={14}/><input className="field" title="Search name, folder, client, matter, category or record ID" placeholder="Find a file, client or matter…" aria-label="Search documents" maxLength={100} value={search} onChange={event => setSearch(event.target.value)}/>{search && <button aria-label="Clear document search" onClick={() => setSearch('')}><X size={14}/></button>}</div>{libraryCounts ? <DocumentExport key={JSON.stringify([exportRequest, search])} request={exportRequest} disabled={searchPending || docsQuery.isFetching || docsQuery.isError}/> : <Button size="sm" variant="outline" onClick={exportDocuments} disabled={!visible.length || docsQuery.isError || searchPending} title="Only the loaded records in this older register"><Download size={14}/> Export loaded CSV</Button>}</div></div>
        {(activeMatter || activeClientContext) && <section className="documents-context-header" aria-label="Selected filing context">
  <div className="documents-context-breadcrumb">
    {activeClientContext && <div className="documents-context-node"><span>CLIENT</span><strong>{activeClientContext.name}</strong>{!activeMatter && <small>Client-level and matter-level records</small>}</div>}
    {activeMatter && <><span className="documents-context-separator" aria-hidden="true">›</span><div className="documents-context-node"><span>MATTER</span><strong>{activeMatter.reference ? activeMatter.reference + ' · ' : ''}{activeMatter.title}</strong></div></>}
  </div>
  <div className="documents-context-summary">
    <span>{activeContextDocumentCount} {activeMatter ? 'loaded document records' : 'client-linked records loaded'}</span>
    {activeClientContext && <span>{activeClientMatterCount} loaded matters</span>}
    <button type="button" onClick={() => { setSearch(''); setFolder('All documents'); setQuickView('all'); setStatusFilter('all'); setCategoryFilter('all'); setDateRange('all'); setRecentOnly(false); setFilingScope('all'); if (activeMatter && activeClientContext) setMatterFilter('all'); else { setClientFilter('all'); setMatterFilter('all'); } }}>{activeMatter ? activeClientContext ? 'All client records' : 'All matters' : 'All clients'}</button>
  </div>
</section>}
<details className="register-options">
        <summary><Filter size={14}/> Filters &amp; sort{sortBy !== 'newest' && ' · ' + pretty(sortBy)}</summary>
        <div className="documents-filters">
          <label><Filter size={13}/><span>Status</span><select className="select-field" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{statuses.map(status => <option key={status} value={status}>{pretty(status)}</option>)}</select></label>
          <label><BriefcaseBusiness size={13}/><span>Matter</span><select className="select-field" value={matterFilter} onChange={event => setMatterFilter(event.target.value)}><option value="all">All matters</option>{visibleMatters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
          <label><span>Added</span><select className="select-field" value={dateRange} onChange={event => setDateRange(event.target.value as DocumentDateRange)}><option value="all">Any time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label>
          <label><Tag size={13}/><span>Category</span><select className="select-field" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map(category => <option key={category} value={category}>{pretty(category)}</option>)}</select></label>
          <label><ArrowDownUp size={13}/><span>Sort</span><select className="select-field" value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option><option value="client">Client</option><option value="matter">Matter</option><option value="category">Category</option><option value="status">Status</option><option value="size">File size</option></select></label>
          {(search || recentOnly || folder !== 'All documents' || selectedFolderId || clientFilter !== 'all' || matterFilter !== 'all' || statusFilter !== 'all' || categoryFilter !== 'all' || quickView !== 'all' || dateRange !== 'all' || filingScope !== 'all') && <button className="documents-clear-filters" onClick={clearFilters}>Clear filters</button>}
        </div>
        </details>
        <details className="register-options">
          <summary><Bookmark size={14}/> {activeSavedView?.name ?? 'Saved views'}</summary>
        <div className="documents-saved-views">
          <div className="documents-saved-views-select"><Bookmark size={14}/><select className="select-field" aria-label="Saved document views" value={activeSavedViewId} onChange={event => applySavedDocumentView(event.target.value)}><option value="">Saved views</option>{savedDocumentViews.map(view => <option key={view.id} value={view.id}>{view.name}</option>)}</select>{activeSavedView && <span className={activeSavedViewModified ? 'is-modified' : ''}>{activeSavedViewModified ? 'Modified' : 'Saved'}</span>}</div>
          <div className="documents-saved-views-actions">
            {activeSavedView && <><Button size="sm" variant="outline" disabled={!activeSavedViewModified || saveDocumentSavedViewMutation.isPending} onClick={updateActiveDocumentView}>Update view</Button><Button size="icon" variant="ghost" aria-label="Delete saved view" title="Delete saved view" disabled={deleteDocumentSavedViewMutation.isPending} onClick={deleteActiveDocumentView}><Trash2 size={14}/></Button></>}
            <Button size="sm" variant="outline" onClick={() => { setShowSaveDocumentView(value => !value); setNewSavedDocumentViewName(activeSavedView?.name ?? ''); }}><BookmarkPlus size={13}/> Save current view</Button>
          </div>
          {showSaveDocumentView && <form className="documents-save-view-form" onSubmit={event => { event.preventDefault(); saveCurrentDocumentView(); }}><input className="field" aria-label="Saved view name" placeholder="View name" maxLength={50} value={newSavedDocumentViewName} onChange={event => setNewSavedDocumentViewName(event.target.value)}/><Button size="sm" disabled={!newSavedDocumentViewName.trim() || saveDocumentSavedViewMutation.isPending} type="submit">Save</Button><Button size="sm" variant="ghost" type="button" onClick={() => setShowSaveDocumentView(false)}>Cancel</Button></form>}
        </div>
        </details>
    {page.items.length > 0 && <div className="documents-selection-bar">
      <label className="documents-select-page"><input type="checkbox" checked={allPageSelected} disabled={bulkUpdateMutation.isPending} onChange={event => togglePageSelection(event.target.checked)}/> Select all {page.items.length} records on this page</label>
      {visible.length > page.items.length && <label className="documents-select-page documents-select-visible"><input type="checkbox" checked={allVisibleSelected} disabled={bulkUpdateMutation.isPending} onChange={event => toggleVisibleSelection(event.target.checked)}/> Select all {visible.length} matching loaded records</label>}
      {selectedDocumentIds.length > 0 && <span>{selectedDocumentIds.length} selected across loaded records</span>}
      <div className="documents-view-toggle" role="group" aria-label="Document view">
        <button type="button" aria-pressed={documentViewMode === 'list'} className={documentViewMode === 'list' ? 'active' : ''} onClick={() => setDocumentViewMode('list')}><List size={14}/> List</button>
        <button type="button" aria-pressed={documentViewMode === 'grid'} className={documentViewMode === 'grid' ? 'active' : ''} onClick={() => setDocumentViewMode('grid')}><LayoutGrid size={14}/> Cards</button>
        <select className="select-field document-density-select" aria-label="Document list density" value={documentDensity} onChange={event => setDocumentDensity(event.target.value as 'comfortable' | 'compact')}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select>
        {documentViewMode === 'list' && <details className="documents-column-menu">
          <summary><Columns3 size={13}/> Columns</summary>
          <div className="documents-column-menu-content">
            {documentColumnOptions.map(option => <label key={option.key}><input type="checkbox" checked={visibleDocumentColumns[option.key]} onChange={() => toggleDocumentColumn(option.key)}/>{option.label}</label>)}
            <button type="button" onClick={resetDocumentColumns}>Reset columns</button>
            <small>Display preferences sync with your account.</small>
          </div>
        </details>}
      </div>
    </div>}
        {(search || folder !== 'All documents' || statusFilter !== 'all' || categoryFilter !== 'all' || dateRange !== 'all') && <div className="documents-active-filters" aria-label="Active document filters">
          <span>FILTERS</span>
          {search && <button type="button" onClick={() => setSearch('')}>Search: {search}<X size={11}/></button>}
          {folder !== 'All documents' && <button type="button" onClick={() => setFolder('All documents')}>Category: {folder}<X size={11}/></button>}{selectedFolderId && <button type="button" onClick={() => setSelectedFolderId('')}>Folder: {activeFolder?.name ?? 'Selected'}<X size={11}/></button>}
          {statusFilter !== 'all' && <button type="button" onClick={() => setStatusFilter('all')}>Status: {pretty(statusFilter)}<X size={11}/></button>}
          {categoryFilter !== 'all' && <button type="button" onClick={() => setCategoryFilter('all')}>Category: {pretty(categoryFilter)}<X size={11}/></button>}
          {dateRange !== 'all' && <button type="button" onClick={() => setDateRange('all')}>Added: last {dateRange} days<X size={11}/></button>}
          <button type="button" className="documents-active-filters-clear" onClick={clearFilters}>Clear all</button>
        </div>}
        {mattersQuery.hasNextPage && <div className="documents-load-more"><span>Loaded {matters.length} matters</span><Button size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 matters'}</Button></div>}
        {hasLibraryPageError && !busy && <div className="notice-band document-cap-notice" role="alert"><span>Some older document, client or matter records could not be loaded. The records already on screen remain available.</span><Button size="sm" variant="outline" onClick={retryLibraryLoads}>Retry failed requests</Button></div>}
        {busy ? (
          <div className="notice-band">Loading firm document records…</div>
        ) : hasInitialLibraryError ? (
          <div className="notice-band document-cap-notice" role="alert">
            <span>{initialLibraryErrorMessage || 'Some document library records could not be loaded.'}</span>
            <Button size="sm" variant="outline" onClick={retryLibraryLoads}>Retry failed requests</Button>
          </div>
        ) : visible.length ? (
          <>
            {documentViewMode === 'list' ? (
              <div className="table-wrap documents-list-view" tabIndex={0} role="region" aria-label="Document results">
                <table className="data-table">
                  <thead><tr><th aria-label="Selection"/><th>Document</th>
                    {(visibleDocumentColumns.client || visibleDocumentColumns.matter) && <th>{[visibleDocumentColumns.client && 'Client', visibleDocumentColumns.matter && 'Matter'].filter(Boolean).join(' / ')}</th>}
                    {(visibleDocumentColumns.folder || visibleDocumentColumns.category) && <th>{[visibleDocumentColumns.folder && 'Folder', visibleDocumentColumns.category && 'Category'].filter(Boolean).join(' / ')}</th>}
                    {visibleDocumentColumns.status && <th>Status</th>}{visibleDocumentColumns.fileSize && <th>File size</th>}{visibleDocumentColumns.dateAdded && <th>Date added</th>}</tr></thead>
                  <tbody>{page.items.map(doc => {
                    const client = getClient(doc);
                    const matter = getMatter(doc.matter_id);
                    return <tr key={doc.id}>
                      <td><input type="checkbox" aria-label={`Select ${doc.name}`} checked={selectedIds.has(doc.id)} disabled={bulkUpdateMutation.isPending} onChange={event => toggleDocumentSelection(doc.id, event.target.checked)}/></td>
                      <td className="file-name-cell"><div className="document-list-name"><span className="document-list-file-icon"><FileText size={15}/></span><div className="document-list-file-copy"><button type="button" className="document-list-open" title={`Open ${doc.name}`} onClick={() => { setEditingDocument(false); setPreviewedDocument(null); setSelectedDoc(doc); }}>{doc.name}</button><span className="document-list-type">{getDocumentFileExtension(doc.name)}</span></div></div></td>
                      {(visibleDocumentColumns.client || visibleDocumentColumns.matter) && <td className="file-context file-ownership">
                        {visibleDocumentColumns.client && <span>{client?.name ?? (matter || doc.client_id || doc.matter_id ? 'Client unavailable' : 'Firm library')}</span>}
                        {visibleDocumentColumns.matter && <span>{matter ? [matter.reference, matter.title].filter(Boolean).join(' · ') : doc.matter_id ? 'Matter unavailable' : 'No matter linked'}</span>}
                      </td>}
                      {(visibleDocumentColumns.folder || visibleDocumentColumns.category) && <td className="file-context">
                        {visibleDocumentColumns.folder && <span>{doc.folder_id ? getFolderPath(doc.folder_id) : 'No folder'}</span>}
                        {visibleDocumentColumns.category && <span>{getFolder(doc)}</span>}
                      </td>}
                      {visibleDocumentColumns.status && <td><span className="status status-neutral">{pretty(doc.status)}</span></td>}
                      {visibleDocumentColumns.fileSize && <td className="mono file-bytes">{doc.file_size == null ? '—' : formatDocumentFileSize(doc.file_size)}</td>}
                      {visibleDocumentColumns.dateAdded && <td className="mono">{formatDocumentDate(doc.created_at)}</td>}
                      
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
                      <label className="document-card-select"><input type="checkbox" aria-label={`Select ${doc.name}`} checked={selectedIds.has(doc.id)} disabled={bulkUpdateMutation.isPending} onChange={event => toggleDocumentSelection(doc.id, event.target.checked)}/><span className="sr-only">Select document</span></label><div className="document-card-icon"><FileText size={22}/><span className="document-card-file-type">{getDocumentFileExtension(doc.name)}</span></div>
                      <div className="document-card-body">
                        <strong title={doc.name}>{doc.name}</strong>
                        <span>{getFolder(doc)}</span>
                        <div className="document-card-meta">
                          {client ? <span><UserRound size={12}/>{client.name}</span> : <span><Folder size={12}/>{matter ? 'Client record unavailable' : 'General firm filing'}</span>}
                          {matter && <span><BriefcaseBusiness size={12}/>{matter.reference || matter.title}</span>}
                        </div>
                        <div className="document-card-footer">
                          <span className="status status-neutral">{pretty(doc.status)}</span>
                          <span>{doc.file_size == null ? 'Size unavailable' : formatDocumentFileSize(doc.file_size)}</span>
                          <time>{formatDocumentDate(doc.created_at)}</time>
                        </div>
                        <button className="document-open-button" onClick={() => { setEditingDocument(false); setPreviewedDocument(null); setSelectedDoc(doc); }}><Eye size={13}/> View details</button>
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
            <h2>{docs.length || documentSearchQuery || libraryCounts?.all ? 'No matching documents' : 'No documents in this view'}</h2>
            <p>{docsQuery.hasNextPage ? 'No loaded records match. Load older records to continue checking.' : documentSearchQuery || libraryCounts?.all ? 'Try a different search or clear your filters.' : docs.length ? 'No records match the current filters.' : 'No document records.'}</p>
            {docs.length || documentSearchQuery || libraryCounts?.all ? <Button size="sm" variant="outline" onClick={clearFilters}>Clear filters</Button> : <Button size="sm" onClick={openUpload}><UploadCloud size={14}/> Upload documents</Button>}
            {docsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={docsQuery.isFetchingNextPage} onClick={() => docsQuery.fetchNextPage()}>{docsQuery.isFetchingNextPage ? 'Loading…' : 'Load older records'}</Button>}
          </div>
        )}
      </section>
    </div>
    {showUpload && <div className="overlay" onClick={() => !saving && !uploadDocumentsMutation.isPending && setShowUpload(false)}>
      <div className="dialog-panel dialog-wide document-dialog" role="dialog" aria-modal="true" aria-label="Prepare filing" onClick={event => event.stopPropagation()}>
        <div className="dialog-header"><h2>Prepare filing</h2><Button disabled={saving||uploadDocumentsMutation.isPending} size="icon" variant="ghost" onClick={() => setShowUpload(false)} aria-label="Close"><X/></Button></div>
        
        <div inert={uploadDocumentsMutation.isPending || saving || !!saved}>
        <div className="document-filing-destination">
          <label className="field-label">Filing destination</label>
          <div className="document-scope-options" role="group" aria-label="Choose filing destination">
            <button type="button" className={uploadScope === 'general' ? 'active' : ''} aria-pressed={uploadScope === 'general'} onClick={() => { setUploadScope('general'); setUploadClient(''); setUploadMatter(''); setUploadFolderId(''); }}><Folder size={15}/> General filing</button>
            <button type="button" className={uploadScope === 'client' ? 'active' : ''} aria-pressed={uploadScope === 'client'} onClick={() => { setUploadScope('client'); setUploadMatter(''); setUploadFolderId(''); }}><UserRound size={15}/> Client</button>
            <button type="button" className={uploadScope === 'matter' ? 'active' : ''} aria-pressed={uploadScope === 'matter'} onClick={() => { setUploadScope('matter'); setUploadFolderId(''); }}><BriefcaseBusiness size={15}/> Matter</button>
          </div>
        </div>
        <div className="form-grid">
          <label className="field-label">Filing folder
            <select className="select-field" value={uploadFolderId} onChange={event => setUploadFolderId(event.target.value)}><option value="">No folder selected</option>{uploadDestinationFolders.map(item => <option key={item.id} value={item.id}>{getFolderPath(item.id)}</option>)}</select>
            {configuredFolderTemplate.length > 0 && <small className="text-muted-foreground">Firm’s preferred matter structure: {configuredFolderTemplate.join(' · ')}. Select a matter and use Apply matter template to create any missing root folders; existing folders are preserved.</small>}
          </label>
          <label className="field-label">Default category
            <select className="select-field" value={uploadFolder} onChange={event => setUploadFolder(event.target.value)}>{allFolders.map(item => <option key={item}>{item}</option>)}</select>
            {configuredDefaultCategory && <small className="text-muted-foreground">Preselected from your firm’s Documents & data settings. You can change it for this upload.</small>}
          </label>
          {documentDefaultsQuery.data?.fileNamingConvention?.trim() && <p className="col-span-full rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground">Firm file-naming standard: <strong className="text-foreground">{documentDefaultsQuery.data.fileNamingConvention}</strong>. Apply this convention when naming files before upload; LegalOS preserves the original file name.</p>}
          {uploadScope !== 'general' && <>
            <label className="field-label">Find client
              <input className="field" value={uploadClientSearch} onChange={event => setUploadClientSearch(event.target.value)} placeholder="Search active or inactive clients…"/>
              <select className="select-field" value={uploadClient} onChange={event => { setUploadClient(event.target.value); setUploadMatter(''); setUploadFolderId(''); }}>
                <option value="">Choose a client</option>
                {uploadClients.map(client => <option key={client.id} value={client.id}>{client.name} ({client.status})</option>)}
              </select>
            </label>
            {clientsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={clientsQuery.isFetchingNextPage} onClick={() => clientsQuery.fetchNextPage()}>{clientsQuery.isFetchingNextPage ? 'Loading clients…' : 'Load next 100 clients'}</Button>}
          </>}
          {uploadScope === 'matter' && <>
            <label className="field-label">Choose matter
              <select className="select-field" value={uploadMatter} onChange={event => { setUploadMatter(event.target.value); setUploadFolderId(''); }} disabled={!uploadClient}>
                <option value="">Choose a matter</option>
                {matters.filter(matter => matter.client_id === uploadClient).map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}
              </select>
            </label>
            {mattersQuery.hasNextPage && <Button size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading matters…' : 'Load next 100 matters'}</Button>}
          </>}
          <label className="field-label">Default description (optional)<textarea className="field document-description" value={uploadDescription} maxLength={2000} onChange={event => setUploadDescription(event.target.value)} placeholder="Used for files without an individual description…"/></label>
          <label className="field-label">Default tags (optional)<input className="field" value={uploadTags} maxLength={900} onChange={event => setUploadTags(event.target.value)} placeholder="e.g. signed, urgent, court filing"/></label>
        </div>
        <label className={isDropActive ? "document-dropzone drag-active" : "document-dropzone"} onDragOver={event => { event.preventDefault(); setIsDropActive(true); }} onDragLeave={() => setIsDropActive(false)} onDrop={event => { event.preventDefault(); setIsDropActive(false); addFilesToQueue(event.dataTransfer.files); }}>
          <UploadCloud size={25}/>
          <strong>{selectedFiles.length ? `${selectedFiles.length} document${selectedFiles.length === 1 ? '' : 's'} selected` : 'Choose documents'}</strong>
          <span>{selectedFiles.length ? 'Select more files to add them to this filing queue' : 'Select one or more files from your device'}</span>
          <input type="file" multiple onChange={event => { addFilesToQueue(event.currentTarget.files ?? []); event.currentTarget.value = ''; }}/>
        </label>
        {selectedFiles.length > 0 && <div className="document-selected-files">
          <div className="document-selected-files-header"><strong>Filing queue</strong><span>{selectedFiles.length} {selectedFiles.length === 1 ? 'file' : 'files'} · {formatDocumentFileSize(queueTotalBytes)} total</span><Button size="sm" variant="outline" onClick={() => setFileCategories(current => ({ ...current, ...Object.fromEntries(selectedFiles.map(file => [fileQueueKey(file), uploadFolder])) }))}>Apply default category to all</Button><Button size="sm" variant="ghost" onClick={() => { setSelectedFiles([]); setPendingDocumentUploads({}); setQueueIndex(0); setFileCategories({}); setFileStatuses({}); setFileDescriptions({}); setFileTags({}); }}>Clear queue</Button></div>
          {review.controls}
          {zeroByteFiles.length > 0 && <div className="notice-band" role="alert"><ShieldCheck size={15}/><span>{zeroByteFiles.length} selected file{zeroByteFiles.length === 1 ? ' has' : 's have'} a size of zero bytes. Check that {zeroByteFiles.length === 1 ? 'it is' : 'they are'} not empty before filing.</span></div>}
          {repeatedQueueNames.length > 0 && <div className="notice-band" role="status"><FileText size={15}/><span>{repeatedQueueNames.length} filename{repeatedQueueNames.length === 1 ? '' : 's'} appears more than once in this queue. Check that these are different intended versions.</span></div>}
          {filingPage.pages>1 && <div className="heading-actions"><Button variant="outline" size="sm" disabled={!filingPage.current} onClick={()=>setQueueIndex(filingPage.current-1)}>Previous</Button><span>Page {filingPage.current+1} of {filingPage.pages} · Duplicate suggestions cover this page</span><Button size="sm" variant="outline" disabled={filingPage.current+1===filingPage.pages} onClick={()=>setQueueIndex(filingPage.current+1)}>Next</Button></div>}
          {filingPage.files.map(file => <div className="document-selected-file" key={fileQueueKey(file)}>
            <div className="document-selected-file-info"><strong>{file.name}</strong>{review.issues.has(file) && <span className="filing-problem">{review.issues.get(file)}</span>}<span>{getDocumentFileExtension(file.name)} · {formatDocumentFileSize(file.size)} · Last modified {Number.isFinite(file.lastModified) ? formatDocumentDate(new Date(file.lastModified).toISOString()) : 'Date unavailable'}</span></div>
            <div className="document-selected-file-fields">
              <label>Category<select className="select-field" value={fileCategories[fileQueueKey(file)] ?? uploadFolder} onChange={event => setFileCategories(current => ({ ...current, [fileQueueKey(file)]: event.target.value }))}>{allFolders.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>Status<select className="select-field" value={fileStatuses[fileQueueKey(file)] ?? 'received'} onChange={event => setFileStatuses(current => ({ ...current, [fileQueueKey(file)]: event.target.value }))}>{['draft','received','reviewed','final','archived'].map(value => <option key={value} value={value}>{pretty(value)}</option>)}</select></label>
            </div>
            <div className="document-selected-file-fields document-selected-file-metadata">
              <label>Description<textarea className="field document-description" value={fileDescriptions[fileQueueKey(file)] ?? uploadDescription} maxLength={2000} onChange={event => setFileDescriptions(current => ({ ...current, [fileQueueKey(file)]: event.target.value }))} placeholder="Description for this file…"/></label>
              <label>Tags<input className="field" value={fileTags[fileQueueKey(file)] ?? uploadTags} maxLength={900} onChange={event => setFileTags(current => ({ ...current, [fileQueueKey(file)]: event.target.value }))} placeholder="e.g. urgent, subpoena, disclosure"/></label>
            </div>
            <Button size="sm" variant="outline" onClick={() => { const key = fileQueueKey(file); setPendingDocumentUploads(current=>{const next={...current}; delete next[key]; return next;}); setSelectedFiles(current => current.filter(item => item !== file)); setFileCategories(current => { const next = { ...current }; delete next[key]; return next; }); setFileStatuses(current => { const next = { ...current }; delete next[key]; return next; }); setFileDescriptions(current => { const next = { ...current }; delete next[key]; return next; }); setFileTags(current => { const next = { ...current }; delete next[key]; return next; }); }}><X size={13}/> Remove</Button>
          </div>)}
        </div>}
        {duplicateFiles.length > 0 && <div className="notice-band document-duplicate-notice" role="status">
          <ShieldCheck size={15}/>
          <div><strong>Possible duplicate files</strong><p>{duplicateFiles.length} selected file{duplicateFiles.length === 1 ? '' : 's'} match existing document metadata. Compare records before proceeding. File contents are not compared.</p>
            <div className="document-duplicate-matches">
              {duplicateFiles.map(({ file, matches }) => <div className="document-duplicate-file" key={fileQueueKey(file)}>
                <strong>{file.name}</strong>
                {matches.map(document => <button type="button" key={document.id} onClick={() => { setPreviewedDocument(null); setSelectedDoc(document); setShowUpload(false); }}>
                  <span>{document.name}</span><small>{pretty(document.status)} · {formatDocumentDate(document.created_at)}</small><span className="document-duplicate-review">Review record</span>
                </button>)}
              </div>)}
            </div>
          </div>
        </div>}
        <div className="document-filing-summary">
          <strong>Filing summary</strong>
          <span><UserRound size={13}/>{uploadScope === 'general' ? 'General firm filing' : selectedUploadClient ? selectedUploadClient.name + ' (' + selectedUploadClient.status + ')' : 'Choose a client'}</span>
          {uploadScope === 'matter' && <span><BriefcaseBusiness size={13}/>{selectedUploadMatter?.title ?? 'Choose a matter'}</span>}
          <span><Folder size={13}/>{selectedUploadFolder ? getFolderPath(selectedUploadFolder.id) : 'No physical folder selected'}</span>
          <span><Tag size={13}/>{selectedFiles.length ? 'Categories: ' + queueCategorySummary.map(item => item.value + ' × ' + item.count).join(', ') : 'Default category: ' + uploadFolder}</span>
          {selectedFiles.length > 0 && <span><Tag size={13}/>{'Statuses: ' + queueStatusSummary.map(item => pretty(item.value) + ' × ' + item.count).join(', ')}</span>}
          {uploadDescription.trim() && <span><FileText size={13}/>{'Default description (unless overridden per file): ' + uploadDescription.trim()}</span>}
          {parseDocumentTags(uploadTags).length > 0 && <span><Tag size={13}/>{'Default tags (unless overridden per file): ' + parseDocumentTags(uploadTags).join(', ')}</span>}
          <span><FileText size={13}/>{selectedFiles.length} {selectedFiles.length === 1 ? 'file' : 'files'} · {formatDocumentFileSize(queueTotalBytes)} total</span>
        </div>
        {!filingDestinationReady && <div className="notice-band" role="alert">Choose a valid filing destination before exporting the manifest. Matter filing requires a matter belonging to the selected client.</div>}
        <div className="notice-band"><ShieldCheck size={15}/> Files are stored in a private firm-scoped bucket. Access requires active firm membership and, for restricted matters, owner status or an explicit matter grant. Quarantined versions cannot be opened or indexed until the scanner clears them. Use Check and release in version history after scanning. If the scanner is offline, files stay on hold.</div>
        </div>
        {saved&&!uploadDocumentsMutation.isPending&&filingPage.pages>1&&<div className="heading-actions">
          <Button variant="outline" size="sm" disabled={!filingPage.current} onClick={()=>setQueueIndex(filingPage.current-1)}>Previous files</Button>
          <span>Saved queue · {filingPage.current+1} / {filingPage.pages}</span>
          <Button variant="outline" size="sm" disabled={filingPage.current+1===filingPage.pages} onClick={()=>setQueueIndex(filingPage.current+1)}>Next files</Button>
        </div>}
        {saved&&uploadScope!=='general'&&restoredDestination.isError&&<div role="alert">Destination unavailable. Check access before resuming. <Button variant="outline" onClick={()=>void restoredDestination.refetch()}>Recheck access</Button></div>}
        {selectedFiles.length>0 && <div className="flex flex-wrap items-center gap-2 text-xs">
          {saved?<><span role="status">Saved for reload in this tab for up to 12 hours. Review the destination before resuming. Sign-out removes recovery.</span>
            <Button size="sm" variant="outline" disabled={uploadDocumentsMutation.isPending} onClick={()=>{if(window.confirm('Remove reload protection and unlock editing? Files will remain in this tab until you leave.'))discardSaved();}}>Unlock and remove saved copy</Button></>
          :<><Button size="sm" variant="outline" disabled={review.blocked||!filingDestinationReady||saving||uploadDocumentsMutation.isPending||zeroByteFiles.length>0} onClick={saveQueue}>{saving?'Encrypting files · '+savedCount+' / '+selectedFiles.length:'Save queue for reload'}</Button>
          <span>On trusted devices, save up to 256 MiB encrypted for 12 hours in this tab. Otherwise keep this page open.</span></>}
        </div>}

        {uploadDocumentsMutation.isPending && <div className="flex flex-wrap items-center gap-3">
          <progress className="min-w-24 flex-1" aria-label="Files confirmed" value={filingCount} max={selectedFiles.length||1}/>
          <span>{filingCount} of {selectedFiles.length} confirmed</span>
          <Button disabled={pausing} variant="outline" onClick={()=>{pauseQueue.current=true;setPausing(true);}}>{pausing?'Finishing active files…':'Pause after active files'}</Button>
        </div>}
        {!uploadDocumentsMutation.isPending && Object.values(pendingDocumentUploads).some(record=>record.digest) && <p role="status">Some files reached storage and need confirmation. Retry with the same filing details to finish without sending those files again.</p>}
        {uploadProgress && <div className="notice-band" role="status">{uploadProgress}</div>}
        <div className="heading-actions">{!uploadDocumentsMutation.isPending && (role === 'owner' || role === 'solicitor') && <Link className="text-link" to="/drafting">Drafting</Link>}<Button variant="outline" disabled={saving||uploadDocumentsMutation.isPending} onClick={() => setShowUpload(false)}>Cancel</Button><Button variant="outline" disabled={!selectedFiles.length || !filingDestinationReady || uploadDocumentsMutation.isPending} onClick={exportFilingManifest}>Download filing manifest</Button><Button disabled={review.blocked || !selectedFiles.length || !filingDestinationReady || zeroByteFiles.length > 0 || saving || uploadDocumentsMutation.isPending} onClick={() => uploadDocumentsMutation.mutate()}>{uploadDocumentsMutation.isPending ? "Uploading…" : (saved || Object.keys(pendingDocumentUploads).length ? "Resume filing " : "Upload ") + selectedFiles.length + (selectedFiles.length === 1 ? " document" : " documents")}</Button></div>
      </div>
    </div>}
    {selectedDoc && <div className="overlay document-detail-overlay" onClick={() => { setSelectedDoc(null); setPreviewedDocument(null); setEditingDocument(false); }}><div className="dialog-panel dialog-wide document-detail-dialog" role="dialog" aria-modal="true" aria-label="Document details" onClick={event => event.stopPropagation()}><div className="dialog-header"><div className="document-detail-title"><div className="document-card-icon"><FileText size={22}/></div><div><h2>{selectedDoc.name}</h2></div></div><Button size="icon" variant="ghost" onClick={() => { setSelectedDoc(null); setPreviewedDocument(null); setEditingDocument(false); }} aria-label="Close"><X/></Button></div>{editingDocument ? <div className="document-edit-form"><div className="form-grid"><label className="field-label">Document name<input className="field" value={editDocumentName} maxLength={255} onChange={event => setEditDocumentName(event.target.value)}/></label><label className="field-label">Filing category<input className="field" value={editDocumentCategory} maxLength={100} onChange={event => setEditDocumentCategory(event.target.value)} placeholder="e.g. Agreements, Evidence"/></label><label className="field-label">Description<textarea className="field document-description" value={editDocumentDescription} maxLength={2000} onChange={event => setEditDocumentDescription(event.target.value)} placeholder="Describe this document and its purpose"/></label><label className="field-label">Tags (comma separated)<input className="field" value={editDocumentTags} maxLength={900} onChange={event => setEditDocumentTags(event.target.value)} placeholder="e.g. signed, urgent, court filing"/></label><label className="field-label">Folder<select className="select-field" value={editDocumentFolderId} onChange={event => setEditDocumentFolderId(event.target.value)}><option value="">No folder</option>{documentFolders.filter(item => (item.scope === 'firm' && !editDocumentClient && !editDocumentMatter) || (item.scope === 'client' && item.client_id === editDocumentClient && !editDocumentMatter) || (item.scope === 'matter' && item.matter_id === editDocumentMatter)).map(item => <option key={item.id} value={item.id}>{getFolderPath(item.id)}</option>)}</select></label><label className="field-label">Status<select className="select-field" value={editDocumentStatus} onChange={event => setEditDocumentStatus(event.target.value)}>{[...new Set([...statuses, selectedDoc.status])].map(status => <option key={status} value={status}>{pretty(status)}</option>)}</select></label><label className="field-label">Client association<select className="select-field" value={editDocumentClient} onChange={event => { setEditDocumentClient(event.target.value); setEditDocumentFolderId(''); if (editDocumentMatter && matters.find(matter => matter.id === editDocumentMatter)?.client_id !== event.target.value) setEditDocumentMatter(''); }}><option value="">No client linked</option>{clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label><label className="field-label">Matter association<select className="select-field" value={editDocumentMatter} onChange={event => { setEditDocumentMatter(event.target.value); setEditDocumentFolderId(''); }} disabled={!editDocumentClient}><option value="">No matter linked</option>{matters.filter(matter => matter.client_id === editDocumentClient).map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label></div>{updateDocumentMutation.error && <div className="notice-band" role="alert">{updateDocumentMutation.error.message}</div>}<div className="heading-actions"><Button variant="outline" onClick={() => { setEditingDocument(false); updateDocumentMutation.reset(); }}>Cancel</Button><Button disabled={!editDocumentName.trim() || updateDocumentMutation.isPending} onClick={() => updateDocumentMutation.mutate()}>{updateDocumentMutation.isPending ? 'Saving…' : 'Save filing details'}</Button></div></div> : <><div className="document-detail-path" aria-label="Document relationships"><span>Firm library</span><span aria-hidden="true">›</span><span>{selectedClient?.name ?? (selectedMatter ? 'Client record unavailable' : 'General firm filing')}</span>{selectedMatter && <><span aria-hidden="true">›</span><strong>{selectedMatter.reference ? selectedMatter.reference + ' · ' : ''}{selectedMatter.title}</strong></>}</div><div className="heading-actions file-tools">
        {currentFile && !documentVersionsQuery.isError && ['application/pdf','image/jpeg','image/png','image/webp','image/gif'].includes(currentFile.mime_type ?? '') &&
          <Button size="sm" variant="outline" disabled={previewingVersionId === currentFile.id}
            onClick={() => void previewDocumentVersion(currentFile.id)}><Eye size={14}/>Preview v{currentFile.version_number}</Button>}
        {selectedDoc.storage_path && selectedDoc.status !== 'upload_failed' && <Button size="sm" disabled={downloadDocumentMutation.isPending} onClick={() => downloadDocumentMutation.mutate(undefined)}><Download size={14}/>{downloadDocumentMutation.isPending ? 'Preparing download…' : 'Download current version'}</Button>}{selectedClient && <Button size="sm" variant="outline" onClick={() => { resetLibraryFilters(); setClientFilter(selectedClient.id); setSelectedDoc(null); setPreviewedDocument(null); }}>View client file</Button>}{selectedMatter && <Button size="sm" variant="outline" onClick={() => { resetLibraryFilters(); setClientFilter(selectedMatter.client_id ?? 'all'); setMatterFilter(selectedMatter.id); setSelectedDoc(null); setPreviewedDocument(null); }}>View matter file</Button>}<Button variant="outline" onClick={() => { setEditDocumentName(selectedDoc.name); setEditDocumentCategory(selectedDoc.category ?? ''); setEditDocumentDescription(selectedDoc.description ?? ''); setEditDocumentTags((selectedDoc.tags ?? []).join(', ')); setEditDocumentStatus(selectedDoc.status); setEditDocumentMatter(selectedDoc.matter_id ?? ''); setEditDocumentClient(selectedDoc.client_id ?? selectedClient?.id ?? ''); setEditDocumentFolderId(selectedDoc.folder_id ?? ''); updateDocumentMutation.reset(); setEditingDocument(true); }}>Rename or move</Button></div><section className="document-preview-placeholder" aria-label="Document file overview"><div className="document-preview-file"><FileText size={28}/><span>{getDocumentFileExtension(selectedDoc.name)}</span></div><div><strong>{selectedDoc.status === 'upload_failed' ? 'Upload needs attention' : selectedDoc.storage_path ? 'Original file available' : 'Filing record only'}</strong><p>{selectedDoc.status === 'upload_failed' ? 'The latest upload attempt failed. The previous available version, if any, remains in version history.' : selectedDoc.storage_path ? ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(selectedDoc.mime_type ?? '') ? 'A secure preview is available from the current version in Version history. You can also download the original file.' : 'This file type does not support inline preview yet. Download the original file from Version history.' : 'No original file has been uploaded. This is a filing record without stored file content.'}</p></div></section><details className="file-metadata"><summary>Filing details, tags and file information</summary><div className="document-detail-grid"><div><span>Folder</span>{selectedDoc.folder_id ? <button type="button" className="document-detail-location-link" onClick={() => { selectPersistentFolder(selectedDoc.folder_id!); setSelectedDoc(null); setPreviewedDocument(null); }} title="Open this filing folder">{getFolderPath(selectedDoc.folder_id)} <FolderOpen size={13}/></button> : <strong>No folder assigned</strong>}</div><div><span>Category</span><strong>{getFolder(selectedDoc)}</strong></div><div><span>Description</span><strong>{selectedDoc.description?.trim() || 'No description'}</strong></div><div><span>Tags</span><strong>{selectedDoc.tags?.length ? selectedDoc.tags.join(', ') : 'No tags'}</strong></div><div><span>Record status</span><strong>{pretty(selectedDoc.status)}</strong></div><div><span>Client</span><strong>{selectedClient?.name ?? (selectedMatter ? 'Client record unavailable' : 'General firm filing')}</strong></div><div><span>Matter</span><strong>{selectedDoc.matter_id ? selectedMatter ? (selectedMatter.reference ? selectedMatter.reference + ' · ' : '') + selectedMatter.title : 'Matter record unavailable' : 'No matter linked'}</strong></div><div><span>Date added</span><strong>{formatDocumentDate(selectedDoc.created_at, true)}</strong></div><div><span>File size</span><strong>{selectedDoc.file_size ? formatDocumentFileSize(selectedDoc.file_size) : 'Not available'}</strong></div><div><span>File type</span><strong>{selectedDoc.mime_type ?? getDocumentFileExtension(selectedDoc.name)}</strong></div><div><span>Record ID</span><strong className="document-id">{selectedDoc.id}</strong></div></div></details><div className="document-detail-panels"><section className="document-detail-panel file-state"><div className="document-detail-panel-heading"><HardDrive size={17}/><div><strong>File availability</strong><span>Current version</span></div></div><span className="document-detail-state">{selectedDoc.status === 'upload_failed' ? 'Upload failed' : selectedDoc.storage_path ? 'Private file stored' : 'No file uploaded'}</span></section><section className="document-detail-panel"><div className="document-detail-panel-heading"><History size={17}/><div><strong>Version history</strong><span>{documentVersions.length} of {documentVersionsQuery.data?.pages[0]?.total ?? 0} versions loaded</span></div></div><div className="document-version-list">{versionUploadProgress && <div className="notice-band" role="status">{versionUploadProgress}</div>}{documentVersionsQuery.isLoading ? <span className="document-detail-state">Loading versions…</span> : documentVersionsQuery.isError && documentVersions.length === 0 ? <span className="document-detail-state">Version history could not be loaded.</span> : documentVersions.length === 0 ? <span className="document-detail-state">No version records available</span> : documentVersions.map(version => <div className="document-version-row" key={version.id}><div className="document-version-info"><strong>Version {version.version_number}{version.is_current ? ' · Current' : ''}</strong><span>{version.original_filename} · {formatDocumentFileSize(version.file_size ?? 0)}</span><span>{version.uploader_name} · {formatDocumentDate(version.uploaded_at)}</span>{version.version_note && <span>{version.version_note}</span>}{version.content_sha256 && <details className="document-version-checksum"><summary>Upload SHA-256 · client-calculated</summary><code>{version.content_sha256}</code></details>}<span className="document-detail-state">{version.status === 'failed' && version.storage_cleaned_at ? 'Failed · file removed' : pretty(version.status)}</span>{version.status === 'available' && <DocumentIntegrity firmId={firmId} documentId={selectedDoc.id} versionId={version.id}/>}</div><div className="document-version-row-actions">{version.status === 'available' && ['application/pdf','image/jpeg','image/png','image/webp','image/gif'].includes(version.mime_type ?? '') && <Button size="sm" variant="outline" disabled={previewingVersionId === version.id} onClick={() => void previewDocumentVersion(version.id)}><Eye size={13}/>{previewingVersionId === version.id ? 'Opening…' : 'Preview'}</Button>}{version.status === 'available' ? <Button size="sm" variant="outline" disabled={downloadDocumentMutation.isPending} onClick={() => downloadDocumentMutation.mutate(version.id)}><Download size={13}/>{downloadDocumentMutation.isPending && downloadDocumentMutation.variables === version.id ? 'Checking…' : 'Download'}</Button> : version.status === 'uploading' && version.can_resume ? version.content_sha256 ? <Button size="sm" variant="outline" disabled={versionUploadPending} onClick={() => void checkRelease(version.id)}>Check and release</Button> : <><input ref={node => { resumeVersionInputs.current[version.id] = node; }} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.rtf,.txt,.csv,.eml,.jpg,.jpeg,.png,.tif,.tiff,.webp" hidden onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void resumeExistingDocumentVersion(file, version.id); }}/><Button size="sm" variant="outline" disabled={versionUploadPending} onClick={() => resumeVersionInputs.current[version.id]?.click()}><UploadCloud size={13}/>Resume upload</Button></> : version.status === 'failed' && version.can_cleanup ? <Button size="sm" variant="outline" disabled={cleanupVersionMutation.isPending} onClick={() => cleanupVersionMutation.mutate(version.id)}><Trash2 size={13}/>{version.storage_cleaned_at ? 'Complete cleanup record' : 'Remove failed upload'}</Button> : null}</div></div>)}</div>{documentVersionsQuery.isFetchNextPageError && <span className="document-detail-state" role="alert">Older versions could not be loaded. Your existing history is still available.</span>}{documentVersionsQuery.hasNextPage && <div className="document-version-actions"><Button size="sm" variant="outline" disabled={documentVersionsQuery.isFetchingNextPage} onClick={() => void documentVersionsQuery.fetchNextPage()}>{documentVersionsQuery.isFetchingNextPage ? 'Loading older versions…' : documentVersionsQuery.isFetchNextPageError ? 'Retry loading older versions' : 'Load older versions'}</Button></div>}<input ref={setVersionFileInput} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.rtf,.txt,.csv,.eml,.jpg,.jpeg,.png,.tif,.tiff,.webp" hidden onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void uploadNewDocumentVersion(file); }}/><div className="document-version-actions"><Button size="sm" variant="outline" disabled={versionUploadPending} onClick={() => versionFileInput?.click()}><UploadCloud size={14}/>{versionUploadPending ? 'Uploading version…' : selectedDoc.status === 'upload_failed' ? 'Retry upload' : 'Upload new version'}</Button></div></section>{previewedDocument?.documentId === selectedDoc.id && previewedVersion?.status === 'available' && !documentVersionsQuery.isError && <section className="document-detail-panel document-preview-panel"><div className="document-detail-panel-heading"><Eye size={17}/><div><strong>Preview · {previewedDocument.name}</strong><span>{previewedVersion ? `Version ${previewedVersion.version_number} · ${previewedVersion.is_current ? 'Current version' : 'Historical version'} · ${formatDocumentDate(previewedVersion.uploaded_at, true)}` : 'Version details unavailable'} · Preview closes after 60 seconds</span></div><div className="document-version-row-actions"><Button size="sm" variant="outline" onClick={() => void previewDocumentVersion(previewedDocument.versionId)}>Refresh</Button><Button size="sm" variant="ghost" onClick={closePreview}>Close</Button></div></div><DocumentPreview file={previewedDocument.file} name={previewedDocument.name} onExpire={closePreview}/></section>}<section className="document-detail-panel document-activity-panel"><div className="document-detail-panel-heading"><History size={17}/><div><strong>Activity</strong><span>{documentActivity.length} of {documentActivityQuery.data?.pages[0]?.total ?? 0} events loaded</span></div></div><div className="document-version-list">{documentActivityQuery.isLoading ? <span className="document-detail-state">Loading activity…</span> : documentActivityQuery.isError && documentActivity.length === 0 ? <span className="document-detail-state">Activity could not be loaded.</span> : documentActivity.length === 0 ? <span className="document-detail-state">No activity recorded</span> : documentActivity.map(event => <div className="document-version-row" key={event.id}><div className="document-version-info"><strong>{event.action_label}</strong>{event.summary && <span>{event.summary}</span>}<span>{event.actor_name} · {new Date(event.created_at).toLocaleString()}</span></div></div>)}</div>{documentActivityQuery.isFetchNextPageError && <span className="document-detail-state" role="alert">Older activity could not be loaded. Your existing history is still available.</span>}{documentActivityQuery.hasNextPage && <div className="document-version-actions"><Button size="sm" variant="outline" disabled={documentActivityQuery.isFetchingNextPage} onClick={() => void documentActivityQuery.fetchNextPage()}>{documentActivityQuery.isFetchingNextPage ? 'Loading older activity…' : documentActivityQuery.isFetchNextPageError ? 'Retry loading older activity' : 'Load older activity'}</Button></div>}</section></div>{selectedDoc.matter_id && <section className="document-related-records" aria-label="Other documents in this matter">
  <div className="document-related-records-heading"><strong>Other documents in this matter</strong><span>{relatedMatterDocuments.length} loaded</span></div>
  {relatedMatterDocuments.length ? <div className="document-related-record-list">{relatedMatterDocuments.slice(0, 6).map(document => <button type="button" key={document.id} onClick={() => { setEditingDocument(false); setPreviewedDocument(null); setSelectedDoc(document); }}>
    <span className="document-related-file-icon"><FileText size={15}/></span><span className="document-related-file-main"><strong>{document.name}</strong><small>{getFolder(document)} · {pretty(document.status)}</small></span><time>{formatDocumentDate(document.created_at)}</time><Eye size={13}/>
  </button>)}</div> : <div className="document-related-empty">No other matter documents in the loaded records.</div>}
  {docsQuery.hasNextPage && <small className="document-related-loading-note">Additional document records may be available after loading older records.</small>}
</section>}<Button variant="outline" onClick={() => { setSelectedDoc(null); setPreviewedDocument(null); setEditingDocument(false); }}>Close details</Button></>}</div></div>}
  </div>;
}
