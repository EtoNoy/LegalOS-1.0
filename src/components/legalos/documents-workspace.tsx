import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Archive, FileText, Folder, FolderOpen, Search, ShieldCheck, UploadCloud, UserRound, BriefcaseBusiness, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeading } from '@/components/legalos/primitives';
import { useFirm } from '@/components/legalos/firm-context';
import { FirmOnboarding } from '@/components/legalos/firm-settings';
import { getFirmRecords } from '@/lib/legalos/firm.functions';

type Doc = { id: string; name: string; category: string | null; status: string; matter_id: string | null; created_at: string };
type Client = { id: string; name: string; status: string };
type Matter = { id: string; client_id: string | null; title: string; reference: string | null };
const folders = ['Client documents', 'Correspondence', 'Court documents', 'Drafts', 'Evidence', 'Financial', 'Identification', 'Other'];
const pretty = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());

export function DocumentsWorkspace() {
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const get = useServerFn(getFirmRecords);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('All documents');
  const [clientFilter, setClientFilter] = useState('all');
  const [showUpload, setShowUpload] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadFolder, setUploadFolder] = useState('Other');
  const [uploadClient, setUploadClient] = useState('');
  const [uploadMatter, setUploadMatter] = useState('');
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [newFolder, setNewFolder] = useState('');
  const docsQuery = useQuery({ queryKey: ['firm', firmId, 'documents-library'], queryFn: () => get({ data: { firmId, kind: 'documents' } }), enabled: !!firmId });
  const clientsQuery = useQuery({ queryKey: ['firm', firmId, 'documents-clients'], queryFn: () => get({ data: { firmId, kind: 'clients' } }), enabled: !!firmId });
  const mattersQuery = useQuery({ queryKey: ['firm', firmId, 'documents-matters'], queryFn: () => get({ data: { firmId, kind: 'matters' } }), enabled: !!firmId });
  const docs = (docsQuery.data ?? []) as Doc[];
  const clients = (clientsQuery.data ?? []) as Client[];
  const matters = (mattersQuery.data ?? []) as Matter[];
  const allFolders = [...folders, ...customFolders];
  const getMatter = (id: string | null) => matters.find(item => item.id === id);
  const getClient = (doc: Doc) => { const matter = getMatter(doc.matter_id); return clients.find(item => item.id === matter?.client_id); };
  const getFolder = (doc: Doc) => doc.category ? pretty(doc.category) : 'Other';
  const visible = useMemo(() => docs.filter(doc => {
    const client = getClient(doc);
    const matchesSearch = [doc.name, doc.category ?? '', doc.status, client?.name ?? '', doc.id].join(' ').toLowerCase().includes(search.toLowerCase());
    const matchesFolder = folder === 'All documents' || getFolder(doc).toLowerCase() === folder.toLowerCase();
    const matchesClient = clientFilter === 'all' || (clientFilter === 'unassigned' ? !client : client?.id === clientFilter);
    return matchesSearch && matchesFolder && matchesClient;
  }), [docs, clients, matters, search, folder, clientFilter]);
  const linkedCount = docs.filter(doc => !!getClient(doc)).length;
  if (!firm) return <FirmOnboarding />;
  const busy = docsQuery.isPending || clientsQuery.isPending || mattersQuery.isPending;
  const addFolder = () => { const value = newFolder.trim(); if (value && !allFolders.some(item => item.toLowerCase() === value.toLowerCase())) setCustomFolders(items => [...items, value]); setNewFolder(''); };
  return <div className="documents-centre">
    <PageHeading title="Document centre" subtitle="A central filing library for your firm's documents.">
      <Button size="sm" onClick={() => setShowUpload(true)}><UploadCloud size={15}/> File a document</Button>
    </PageHeading>
    <div className="stats-row">
      <div className="stat"><div className="stat-label"><FileText size={14}/> Document records</div><div className="stat-number">{docs.length}</div><div className="stat-comparison"><span>Across the firm</span></div></div>
      <div className="stat"><div className="stat-label"><UserRound size={14}/> Client-linked</div><div className="stat-number">{linkedCount}</div><div className="stat-comparison"><span>Appear in client profiles</span></div></div>
      <div className="stat"><div className="stat-label"><Folder size={14}/> Filing folders</div><div className="stat-number">{allFolders.length}</div><div className="stat-comparison"><span>Suggested filing structure</span></div></div>
      <div className="stat"><div className="stat-label"><ShieldCheck size={14}/> Storage status</div><div className="stat-number">Setup</div><div className="stat-comparison"><span>Private storage not connected</span></div></div>
    </div>
    <div className="documents-layout">
      <aside className="documents-sidebar">
        <div className="documents-side-title">LIBRARY</div>
        <button className={folder === 'All documents' ? 'document-folder active' : 'document-folder'} onClick={() => setFolder('All documents')}><FolderOpen size={16}/> All documents <span>{docs.length}</span></button>
        {allFolders.map(item => <button key={item} className={folder === item ? 'document-folder active' : 'document-folder'} onClick={() => setFolder(item)}><Folder size={16}/>{item}<span>{docs.filter(doc => getFolder(doc).toLowerCase() === item.toLowerCase()).length}</span></button>)}
        <div className="documents-add-folder"><input className="field" aria-label="New folder name" placeholder="New folder name" value={newFolder} onChange={event => setNewFolder(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') addFolder(); }}/><Button size="sm" variant="outline" onClick={addFolder} disabled={!newFolder.trim()}><Plus size={14}/></Button></div>
        <div className="documents-side-title client-folder-title">CLIENT FILES</div>
        <button className={clientFilter === 'all' ? 'document-folder active' : 'document-folder'} onClick={() => setClientFilter('all')}><UsersIcon/> All clients <span>{clients.length}</span></button>
        {clients.map(client => <button key={client.id} className={clientFilter === client.id ? 'document-folder active' : 'document-folder'} onClick={() => setClientFilter(client.id)}><UserRound size={15}/><span className="document-client-name">{client.name}</span><span>{docs.filter(doc => getClient(doc)?.id === client.id).length}</span></button>)}
        <button className={clientFilter === 'unassigned' ? 'document-folder active' : 'document-folder'} onClick={() => setClientFilter('unassigned')}><Archive size={15}/> General / unassigned</button>
      </aside>
      <section className="documents-main">
        <div className="documents-toolbar"><div><h2>{clientFilter !== 'all' && clientFilter !== 'unassigned' ? clients.find(item => item.id === clientFilter)?.name ?? folder : folder}</h2><p>{visible.length} document {visible.length === 1 ? 'record' : 'records'}</p></div><div className="directory-search"><Search size={14}/><input className="field" placeholder="Search documents…" aria-label="Search documents" value={search} onChange={event => setSearch(event.target.value)}/></div></div>
        {busy ? <div className="notice-band">Loading firm document records…</div> : docsQuery.error || clientsQuery.error || mattersQuery.error ? <div className="notice-band" role="alert">{(docsQuery.error || clientsQuery.error || mattersQuery.error)?.message}</div> : visible.length ? <div className="documents-grid">{visible.map(doc => { const client = getClient(doc); const matter = getMatter(doc.matter_id); return <article className="document-card" key={doc.id}><div className="document-card-icon"><FileText size={22}/></div><div className="document-card-body"><strong title={doc.name}>{doc.name}</strong><span>{getFolder(doc)}</span><div className="document-card-meta">{client ? <span><UserRound size={12}/>{client.name}</span> : <span><Folder size={12}/>General filing</span>}{matter && <span><BriefcaseBusiness size={12}/>{matter.reference || matter.title}</span>}</div><div className="document-card-footer"><span className="status status-neutral">{pretty(doc.status)}</span><time>{new Date(doc.created_at).toLocaleDateString('en-AU')}</time></div></div></article>; })}</div> : <div className="empty-state"><FolderOpen size={28}/><h2>No documents in this view</h2><p>File a document to start building the firm's organised library.</p><Button size="sm" onClick={() => setShowUpload(true)}><UploadCloud size={14}/> File a document</Button></div>}
      </section>
    </div>
    <div className="documents-security-note"><ShieldCheck size={17}/><div><strong>Private legal document storage is a core requirement.</strong><p>This screen currently displays document records only. Upload, download, version history, folder persistence and storage security will be implemented in a separate backend phase. Do not store real client files here yet.</p></div></div>
    {showUpload && <div className="overlay" onClick={() => setShowUpload(false)}><div className="dialog-panel dialog-wide" role="dialog" aria-modal="true" aria-label="File a document" onClick={event => event.stopPropagation()}><div className="dialog-header"><h2>File a document</h2><Button size="icon" variant="ghost" onClick={() => setShowUpload(false)} aria-label="Close"><X/></Button></div><p className="sample-note">Choose how this document should be organised. This is a filing-flow preview; uploading is not connected yet.</p><label className="document-dropzone"><UploadCloud size={25}/><strong>{selectedFile?.name ?? 'Choose a document'}</strong><span>{selectedFile ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB` : 'Select a file from your device'}</span><input type="file" onChange={event => setSelectedFile(event.target.files?.[0] ?? null)}/></label><div className="form-grid"><label className="field-label">File in folder<select className="select-field" value={uploadFolder} onChange={event => setUploadFolder(event.target.value)}>{allFolders.map(item => <option key={item}>{item}</option>)}</select></label><label className="field-label">Associate with client<select className="select-field" value={uploadClient} onChange={event => { setUploadClient(event.target.value); setUploadMatter(''); }}><option value="">No client — general firm filing</option>{clients.map(client => <option key={client.id} value={client.id}>{client.name} ({client.status})</option>)}</select></label><label className="field-label">Matter (optional)<select className="select-field" value={uploadMatter} onChange={event => setUploadMatter(event.target.value)} disabled={!uploadClient}><option value="">No matter selected</option>{matters.filter(matter => matter.client_id === uploadClient).map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label></div><div className="notice-band"><ShieldCheck size={15}/> Client association is independent of client status. Active and inactive clients can both have a document library.</div><div className="heading-actions"><Button variant="outline" onClick={() => setShowUpload(false)}>Cancel</Button><Button disabled>Upload unavailable until secure storage is connected</Button></div></div></div>}
  </div>;
}
function UsersIcon() { return <UserRound size={15}/>; }
