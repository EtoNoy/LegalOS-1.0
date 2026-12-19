import { useScheduleDay } from './use-schedule-day';
import { ProfilePages } from './profile-pages';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { isDisclosureOverdue, type DisclosureStatus } from '@/lib/legalos/disclosure-utils';
import { createMatterDisclosure, deleteMatterDisclosure, getMatterDisclosure, updateMatterDisclosure } from '@/lib/legalos/disclosure.functions';

const SOURCES = ['prosecution', 'police', 'court', 'other'] as const;
const STATUSES = ['requested', 'part_received', 'received', 'not_available', 'not_required'] as const;
const sourceLabel = (value: string) => ({ prosecution: 'Prosecution', police: 'Police', court: 'Court', other: 'Other' }[value] ?? value);
const statusLabel = (value: string) => ({ requested: 'Requested', part_received: 'Part received', received: 'Received', not_available: 'Not available', not_required: 'Not required' }[value] ?? value);
type Disclosure = { id: string; title: string; description: string | null; source: string; status: DisclosureStatus; requested_on: string; due_on: string | null; received_on: string | null; document_id: string | null; notes: string | null };
type DocumentOption = { id: string; name: string; category: string | null };

export function MatterDisclosure({ matterId, documents }: { matterId: string; documents: DocumentOption[] }) {
  const { firm, role } = useFirm();
  const firmId = firm?.id ?? '';
  const canManage = role === 'owner' || role === 'solicitor';
  const queryClient = useQueryClient();
  const load = useServerFn(getMatterDisclosure);
  const add = useServerFn(createMatterDisclosure);
  const update = useServerFn(updateMatterDisclosure);
  const remove = useServerFn(deleteMatterDisclosure);
  const queryKey = ['firm', firmId, 'matter-disclosure', matterId];
  const today = useScheduleDay();
  const [view,setView]=useState<'all'|'outstanding'|'received'|'overdue'>('all');
  const [offset,setOffset]=useState(0);
  const query = useQuery({ queryKey:[...queryKey,view,offset,today], queryFn: ({signal}) => load({ data: { firmId, matterId, view, offset, today },signal }), enabled: !!firmId && !!matterId });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState<(typeof SOURCES)[number]>('prosecution');
  const [requestedOn, setRequestedOn] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [notes, setNotes] = useState('');
  const [documentId, setDocumentId] = useState('');
  const invalidate = async () => { await Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'client'] })]); };
  const create = useMutation({
    mutationFn: () => add({ data: { firmId, matterId, title, description, source, requestedOn, dueOn: dueOn || null, receivedOn: null, status: 'requested', documentId: documentId || null, notes } }),
    onSuccess: async () => { toast.success('Disclosure item added.'); setAdding(false); setView('all'); setOffset(0); setRequestedOn(''); setTitle(''); setDescription(''); setDueOn(''); setNotes(''); setDocumentId(''); await invalidate(); },
    onError: error => toast.error(error.message),
  });
  const change = useMutation({
    mutationFn: (item: Disclosure & { patch: { status?: typeof STATUSES[number]; documentId?: string | null; receivedOn?: string | null } }) => update({ data: { firmId, matterId, id: item.id, ...item.patch } }),
    onSuccess: invalidate,
    onError: error => toast.error(error.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => remove({ data: { firmId, matterId, id } }),
    onSuccess: async () => { toast.success('Disclosure record removed.'); await invalidate(); },
    onError: error => toast.error(error.message),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); create.mutate(); };

  const disclosureItems = (query.data?.records ?? []) as Disclosure[];
  const overdue = (item: Disclosure) => isDisclosureOverdue(item, today);
  const summary = query.data?.summary;

  return <section className="profile-section matter-disclosure-section">
    <div className="section-heading"><div><h2>Disclosure register</h2><p>Track each request and production separately. Link a received item to its filed document.</p></div><Button size="sm" onClick={() => {if(!requestedOn)setRequestedOn(today);setAdding(value => !value);}}><Plus size={14}/> Add disclosure item</Button></div>
    <label className="text-sm">Show requests<select className="select-field" value={view} onChange={e=>{setOffset(0);setView(e.target.value as typeof view);}}>
      <option value="all">All requests</option><option value="outstanding">Outstanding</option><option value="received">Received</option><option value="overdue">Overdue</option>
    </select></label>
    {query.isPending ? <p role="status">Loading disclosure register…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message} <button type="button" onClick={()=>offset?setOffset(0):void query.refetch()}>{offset?'Return to first page':'Retry'}</button></div> : <>
      <p className="muted-copy">All requests in this matter · {query.data.matched} matching the filter</p>
      <div className="stats-row">
        <div className="stat"><div className="stat-label">Items tracked</div><div className="stat-number">{summary?.total}</div></div>
        <div className="stat"><div className="stat-label">Outstanding</div><div className="stat-number">{summary?.outstanding}</div></div>
        <div className="stat"><div className="stat-label">Received</div><div className="stat-number">{summary?.received}</div></div>
        <div className="stat"><div className="stat-label">Overdue</div><div className="stat-number">{summary?.overdue}</div></div>
      </div>
      {adding && <form className="form-stack mt-4" onSubmit={submit}>
        <label>What was requested?<input className="field" required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Body-worn camera footage"/></label>
        <label>Details<textarea className="field" rows={2} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} placeholder="Scope, date range, exhibit reference…"/></label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>Source<select className="select-field" value={source} onChange={event => setSource(event.target.value as typeof source)}>{SOURCES.map(value => <option key={value} value={value}>{sourceLabel(value)}</option>)}</select></label>
          <label>Requested on<input className="field" type="date" required value={requestedOn} onChange={event => setRequestedOn(event.target.value)}/></label>
          <label>Due date<input className="field" type="date" min={requestedOn} value={dueOn} onChange={event => setDueOn(event.target.value)}/></label>
          <label>Related document<select className="select-field" value={documentId} onChange={event => setDocumentId(event.target.value)}><option value="">Not linked</option>{documents.map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}</select></label>
        </div>
        <label>Notes<textarea className="field" rows={2} maxLength={4000} value={notes} onChange={event => setNotes(event.target.value)}/></label>
        <div className="heading-actions"><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Save request'}</Button><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
      </form>}
      <ProfilePages label="Requests" offset={offset} size={100} shown={disclosureItems.length} total={query.data.matched} change={setOffset}/>
      {disclosureItems.length ? <div className="task-list mt-4">{disclosureItems.map((item: Disclosure) => <article className="task-item" key={item.id}>
        <div className="min-w-0 flex-1">
          <h3>{item.title} <small className="muted-copy">· {sourceLabel(item.source)}</small></h3>
          {item.description && <p className="muted-copy">{item.description}</p>}
          <small className={overdue(item) ? 'text-destructive font-medium' : 'muted-copy'}>Requested {item.requested_on}{item.due_on ? ' · Due ' + item.due_on : ''}{item.received_on ? ' · Received ' + item.received_on : ''}{overdue(item) ? ' · OVERDUE' : ''}</small>
          {item.document_id && <p className="muted-copy mt-1"><FileText size={13} className="inline"/> {documents.find(doc => doc.id === item.document_id)?.name ?? 'Linked document'}</p>}
          {item.notes && <p className="muted-copy mt-1">{item.notes}</p>}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <select className="select-field w-auto" aria-label={'Disclosure status for ' + item.title} value={item.status} disabled={change.isPending} onChange={event => change.mutate({ ...item, patch: { status: event.target.value as typeof STATUSES[number], receivedOn: event.target.value === 'received' ? (item.received_on || today) : item.received_on } })}>{STATUSES.map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}</select>
            <label className="text-xs muted-copy">Received date <input className="field mt-1" aria-label={'Received date for ' + item.title} type="date" value={item.received_on ?? ''} onChange={event => change.mutate({ ...item, patch: { receivedOn: event.target.value || null } })}/></label>
            <label className="text-xs muted-copy">Linked document <select className="select-field mt-1" aria-label={'Linked document for ' + item.title} value={item.document_id ?? ''} onChange={event => change.mutate({ ...item, patch: { documentId: event.target.value || null } })}><option value="">Not linked</option>{documents.map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}</select></label>
            {canManage && <Button size="sm" variant="ghost" aria-label={'Remove ' + item.title} onClick={() => { if (window.confirm('Remove this disclosure record? The audit history will retain the change.')) del.mutate(item.id); }}><Trash2 size={13}/></Button>}
          </div>
        </div>
      </article>)}</div> : <div className="empty-state compact"><FileText size={20}/><h3>{offset?'No requests on this page':view==='all'?'No disclosure items yet':'No requests match the filter'}</h3></div>}
    </>}
  </section>;
}
