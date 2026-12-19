import { RegisterDocument } from './register-document';
import { useRegisterDocuments } from './use-register-documents';
import { CustodyHistory } from './custody-history';
import { ProfilePages } from './profile-pages';
import { useScheduleZone } from './schedule-zone';
import { deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ClipboardList, Plus, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { addEvidenceCustodyEvent, createMatterEvidence, getMatterEvidence, updateMatterEvidence } from '@/lib/legalos/evidence.functions';
import { CUSTODY_EVENT_TYPES, EVIDENCE_TYPES, custodyEventLabel, evidenceTypeLabel, sortCustodyEvents } from '@/lib/legalos/evidence-utils';

type Doc = { id: string; name: string; category: string | null };
type Evidence = { id: string; exhibit_reference: string | null; title: string; evidence_type: string; source_name: string | null; source_reference: string | null; obtained_on: string | null; document_id: string | null; description: string | null; created_at: string };
type Custody = { id: string; evidence_id: string; event_type: string; occurred_at: string; from_person: string | null; to_person: string | null; location: string | null; notes: string | null };


export function MatterEvidence({ matterId, documents: initialDocuments }: { matterId: string; documents: Doc[] }) {
  const [custodyFor, setCustodyFor] = useState('');
  const zone = useScheduleZone(!!custodyFor);
  const localDateTimeInput = () => wallInput(new Date().toISOString(), zone);
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const queryClient = useQueryClient();
  const load = useServerFn(getMatterEvidence);
  const add = useServerFn(createMatterEvidence);
  const update = useServerFn(updateMatterEvidence);
  const addCustody = useServerFn(addEvidenceCustodyEvent);
  const queryKey = ['firm', firmId, 'matter-evidence', matterId];
  const [offset,setOffset]=useState(0);
  const [adding, setAdding] = useState(false);
  const [term,setTerm]=useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<(typeof EVIDENCE_TYPES)[number] | 'all'>('all');
  const filtered=!!search||typeFilter!=='all';
  const query = useQuery({ queryKey:[...queryKey,'register',offset,search,typeFilter], gcTime:0, queryFn: ({signal}) => load({ data: { firmId, matterId, offset, search, ...(typeFilter==='all'?{}:{evidenceType:typeFilter}) },signal }), enabled: !!firmId && !!matterId });
  const [title, setTitle] = useState('');
  const [exhibit, setExhibit] = useState('');
  const [type, setType] = useState<(typeof EVIDENCE_TYPES)[number]>('document');
  const [source, setSource] = useState('');
  const [sourceReference, setSourceReference] = useState('');
  const [obtainedOn, setObtainedOn] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [description, setDescription] = useState('');
  const [custodyType, setCustodyType] = useState<(typeof CUSTODY_EVENT_TYPES)[number]>('received');
  const [fromPerson, setFromPerson] = useState('');
  const [toPerson, setToPerson] = useState('');
  const [location, setLocation] = useState('');
  const [custodyNotes, setCustodyNotes] = useState('');
  const [occurredAt, setOccurredAt] = useState(localDateTimeInput);
  const refresh = async () => Promise.all([queryClient.invalidateQueries({ queryKey }), queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'client'] })]);
  const create = useMutation({
    mutationFn: () => add({ data: { firmId, matterId, title, exhibitReference: exhibit, evidenceType: type, sourceName: source, sourceReference, obtainedOn: obtainedOn || null, documentId: documentId || null, description } }),
    onSuccess: async () => { toast.success('Evidence item added.'); setOffset(0); setAdding(false); setTitle(''); setExhibit(''); setSource(''); setSourceReference(''); setDescription(''); setDocumentId(''); setObtainedOn(''); await refresh(); },
    onError: error => toast.error(error.message),
  });
  const amend = useMutation({
    mutationFn: (item: Evidence & { documentId: string }) => update({ data: { firmId, matterId, evidenceId: item.id, documentId: item.documentId || null } }),
    onSuccess: refresh, onError: error => toast.error(error.message),
  });
  const custody = useMutation({
    mutationFn: () => addCustody({ data: { firmId, matterId, evidenceId: custodyFor, eventType: custodyType, occurredAt: new Date(deadlineInstant(occurredAt, zone)).toISOString(), fromPerson, toPerson, location, notes: custodyNotes } }),
    onSuccess: async () => { toast.success('Custody event recorded.'); setCustodyFor(''); setFromPerson(''); setToPerson(''); setLocation(''); setCustodyNotes(''); await refresh(); },
    onError: error => toast.error(error.message),
  });
  const events = useMemo(() => sortCustodyEvents((query.data?.events ?? []) as Custody[]), [query.data?.events]);
  const itemEvents = (id: string) => events.filter(event => event.evidence_id === id);
  const submit = (event: FormEvent) => { event.preventDefault(); create.mutate(); };
  const submitCustody = (event: FormEvent) => { event.preventDefault(); custody.mutate(); };
  const items = (query.data?.items ?? []) as Evidence[];
  const documents=useRegisterDocuments(firmId,matterId,initialDocuments,[documentId,...items.map(item=>item.document_id)]);
  return <section className="profile-section matter-evidence-section">
    <div className="section-heading"><div><h2>Evidence register</h2><p>Index exhibits and record handling history. Store original files in the secure Document Centre and link them here.</p></div><Button size="sm" onClick={() => setAdding(value => !value)}><Plus size={14}/> Add evidence</Button></div>
    <form className="filter-bar mt-4" onSubmit={event=>{event.preventDefault();setOffset(0);setSearch(term.trim())}}>
      <input className="field" aria-label="Search evidence" maxLength={100} placeholder="Search all exhibits, descriptions and sources" value={term} onChange={event=>setTerm(event.target.value)}/>
      <select className="select-field" aria-label="Filter evidence type" value={typeFilter} onChange={event=>{setOffset(0);setTypeFilter(event.target.value as typeof typeFilter);setSearch(term.trim())}}><option value="all">All evidence types</option>{EVIDENCE_TYPES.map(value=><option key={value} value={value}>{evidenceTypeLabel(value)}</option>)}</select>
      <Button type="submit" size="sm"><Search size={14}/>Search all</Button>
      {(filtered||term)&&<Button size="sm" variant="outline" type="button" onClick={()=>{setOffset(0);setSearch('');setTerm('');setTypeFilter('all')}}>Clear</Button>}
    </form>
    {search&&<p className="muted-copy">Results for “{search}”</p>}
    {query.isPending ? <p role="status">Loading evidence register…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message} <button type="button" onClick={()=>offset?setOffset(0):void query.refetch()}>{offset?'Return to first page':'Retry'}</button></div> : <>
      <div className="stats-row">
        <div className="stat"><div className="stat-label">{filtered?'Matching evidence':'Evidence items'}</div><div className="stat-number">{query.data.itemCount}</div></div>
        <div className="stat"><div className="stat-label">Exhibit references on page</div><div className="stat-number">{items.filter(item => !!item.exhibit_reference).length}</div></div>
        <div className="stat"><div className="stat-label">Matter handling events</div><div className="stat-number">{query.data.eventCount}</div></div>
      </div>
      <ProfilePages label="Evidence" offset={offset} size={100} shown={items.length} total={query.data.itemCount} change={setOffset}/>
      {adding && <form className="form-stack mt-4" onSubmit={submit}>
        <label>Evidence description<input className="field" required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. CCTV from station entrance"/></label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>Exhibit reference<input className="field" maxLength={100} value={exhibit} onChange={event => setExhibit(event.target.value)} placeholder="e.g. Exhibit A / P-01"/></label>
          <label>Evidence type<select className="select-field" value={type} onChange={event => setType(event.target.value as typeof type)}>{EVIDENCE_TYPES.map(value => <option key={value} value={value}>{evidenceTypeLabel(value)}</option>)}</select></label>
          <label>Source / supplied by<input className="field" maxLength={200} value={source} onChange={event => setSource(event.target.value)} placeholder="Police, client, witness…"/></label>
          <label>Source reference<input className="field" maxLength={200} value={sourceReference} onChange={event => setSourceReference(event.target.value)} placeholder="Exhibit number, occurrence ID…"/></label>
          <label>Date obtained<input className="field" type="date" value={obtainedOn} onChange={event => setObtainedOn(event.target.value)}/></label>
          <RegisterDocument firmId={firmId} matterId={matterId} documents={documents} value={documentId} change={setDocumentId} label="Related document"/>
        </div>
        <label>Notes<textarea className="field" rows={3} maxLength={4000} value={description} onChange={event => setDescription(event.target.value)} placeholder="Description, condition, location or relevance…"/></label>
        <div className="heading-actions"><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Save evidence item'}</Button><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
      </form>}
      {items.length ? <div className="task-list mt-4">{items.map(item => <article className="task-item items-start" key={item.id}>
        <div className="min-w-0 flex-1">
          <h3>{item.exhibit_reference ? <><strong>{item.exhibit_reference}</strong> · </> : null}{item.title}</h3>
          <p className="muted-copy">{evidenceTypeLabel(item.evidence_type)}{item.source_name ? ' · Source: ' + item.source_name : ''}{item.source_reference ? ' · Ref: ' + item.source_reference : ''}{item.obtained_on ? ' · Obtained ' + item.obtained_on : ''}</p>
          {item.description && <p className="muted-copy">{item.description}</p>}
          {itemEvents(item.id).slice(0, 1).map(latest => <p className="muted-copy mt-1" key={latest.id}>Latest handling: {custodyEventLabel(latest.event_type)} · {new Date(latest.occurred_at).toLocaleString('en-AU', { timeZone: zone })}{latest.to_person ? ' · With ' + latest.to_person : ''}{latest.location ? ' · ' + latest.location : ''}</p>)}
          <RegisterDocument firmId={firmId} matterId={matterId} documents={documents} value={item.document_id??''} label={'Linked document for '+item.title} disabled={amend.isPending} change={id=>amend.mutate({...item,documentId:id})}/>
          <div className="mt-3 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2"><strong className="text-sm"><ShieldCheck size={14} className="inline mr-1"/> Handling history {query.data.eventCount===events.length && <>({itemEvents(item.id).length})</>}</strong><Button size="sm" variant="outline" disabled={custody.isPending} onClick={() => {
              if (custodyFor && custodyFor !== item.id && !window.confirm('Discard the current handling draft and switch evidence items?')) return;
              setCustodyType('received'); setFromPerson(''); setToPerson(''); setLocation(''); setCustodyNotes(''); setOccurredAt(localDateTimeInput()); setCustodyFor(custodyFor === item.id ? '' : item.id); }}><Plus size={13}/> Record event</Button></div>
            {custodyFor === item.id && <form className="form-stack mt-3" onSubmit={submitCustody}>
              <label>Event<select className="select-field" value={custodyType} onChange={event => setCustodyType(event.target.value as typeof custodyType)}>{CUSTODY_EVENT_TYPES.map(value => <option key={value} value={value}>{custodyEventLabel(value)}</option>)}</select></label>
              <label>When ({zone})<input className="field" type="datetime-local" required value={occurredAt} onChange={event => setOccurredAt(event.target.value)}/></label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label>From<input className="field" maxLength={200} value={fromPerson} onChange={event => setFromPerson(event.target.value)}/></label><label>To<input className="field" maxLength={200} value={toPerson} onChange={event => setToPerson(event.target.value)}/></label><label>Location<input className="field" maxLength={300} value={location} onChange={event => setLocation(event.target.value)}/></label></div>
              <label>Details<textarea className="field" rows={2} maxLength={4000} value={custodyNotes} onChange={event => setCustodyNotes(event.target.value)}/></label>
              <div className="heading-actions"><Button type="submit" disabled={custody.isPending}>{custody.isPending ? 'Recording…' : 'Record custody event'}</Button><Button type="button" variant="ghost" disabled={custody.isPending} onClick={() => setCustodyFor('')}>Cancel</Button></div>
            </form>}
            {query.data.eventCount>events.length ? <CustodyHistory firmId={firmId} matterId={matterId} evidenceId={item.id} zone={zone}/> : itemEvents(item.id).length ? <ol className="mt-3 space-y-2">{itemEvents(item.id).map(event => <li className="border-l-2 pl-3 text-sm" key={event.id}><strong>{custodyEventLabel(event.event_type)}</strong><p className="muted-copy">{new Date(event.occurred_at).toLocaleString('en-AU', { timeZone: zone })}{event.from_person ? ' · From ' + event.from_person : ''}{event.to_person ? ' · To ' + event.to_person : ''}{event.location ? ' · ' + event.location : ''}</p>{event.notes && <p className="muted-copy">{event.notes}</p>}</li>)}</ol> : <p className="muted-copy mt-2">No handling events recorded yet.</p>}
          </div>
        </div>
      </article>)}</div> : <div className="empty-state compact"><ClipboardList size={20}/><h3>{filtered ? 'No matching evidence' : 'No evidence recorded'}</h3><p>{filtered ? 'Try a different search or evidence type.' : 'Add evidence as it is received, then record each transfer, inspection or storage event.'}</p></div>}
    </>}
  </section>;
}
