import { useScheduleZone } from './schedule-zone';
import { deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Download, FileText, Mail, MessageSquare, Phone, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Modal, PageHeading, Status } from '@/components/legalos/primitives';
import { useFirm } from '@/components/legalos/firm-context';
import { FirmOnboarding } from '@/components/legalos/firm-settings';
import { useGlobalSearchRequest } from '@/components/legalos/global-search-context';
import { addClientActivity } from '@/lib/legalos/crm.functions';
import { getFirmCommunicationPage, getFirmRecords } from '@/lib/legalos/firm.functions';
import { buildCrmCsv, isWithinLocalDateRange } from '@/lib/legalos/crm-utils';

type Channel = 'internal_note' | 'email' | 'phone' | 'meeting' | 'other';
type CommunicationRecord = {
  id: string;
  client_id: string | null;
  matter_id: string | null;
  channel: string;
  direction: string;
  subject: string | null;
  body: string | null;
  occurred_at: string;
  created_at: string;
  client_name: string | null;
  matter_title: string | null;
  matter_reference: string | null;
};
type ClientRow = { id: string; name: string; email: string | null; phone: string | null; status: string };
type MatterRow = { id: string; client_id: string | null; title: string; reference: string | null; status: string };

const PAGE_SIZE = 100;
const channelLabel = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const dateLabel = (value: string, zone: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
};

function downloadCsv(rows: CommunicationRecord[]) {
  const csv = buildCrmCsv(
    ['Occurred at', 'Type', 'Direction', 'Subject', 'Details', 'Client', 'Matter'],
    rows.map(row => [
      row.occurred_at,
      row.channel,
      row.channel === 'internal_note' ? 'Internal' : row.direction,
      row.subject ?? '',
      row.body ?? '',
      row.client_name ?? 'No client linked',
      row.matter_id ? `${row.matter_reference ? row.matter_reference + ' · ' : ''}${row.matter_title ?? 'Matter record unavailable'}` : 'General client activity',
    ]),
  );
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'legalos-communications.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export function CommunicationsWorkspace() {
  const [showEditor, setShowEditor] = useState(false);
  const zone = useScheduleZone(showEditor);
  const localDateTimeInput = () => wallInput(new Date().toISOString(), zone);
  const { firm } = useFirm();
  const { request: searchRequest, clearRequest: clearSearchRequest } = useGlobalSearchRequest();
  const firmId = firm?.id ?? '';
  const queryClient = useQueryClient();
  const getRecords = useServerFn(getFirmRecords);
  const getCommunications = useServerFn(getFirmCommunicationPage);
  const addActivity = useServerFn(addClientActivity);
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [directionFilter, setDirectionFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedCommunication, setSelectedCommunication] = useState<CommunicationRecord | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState('');
  const [matterId, setMatterId] = useState('');
  const [channel, setChannel] = useState<Channel>('internal_note');
  const [direction, setDirection] = useState<'inbound' | 'outbound'>('outbound');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => localDateTimeInput());

  const communicationsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'communications'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getCommunications({ data: { firmId, offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: lastPage => lastPage.nextOffset ?? undefined,
    enabled: !!firmId,
  });
  const clientsQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'communications-clients'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getRecords({ data: { firmId, kind: 'clients', offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId && showEditor,
  });
  const mattersQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'communications-matters'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getRecords({ data: { firmId, kind: 'matters', offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId && showEditor,
  });

  const communications = useMemo(() => communicationsQuery.data?.pages.flatMap(page => page.records) ?? [], [communicationsQuery.data]);
  const totalCommunicationRecords = communicationsQuery.data?.pages[0]?.total ?? 0;
  useEffect(() => {
    if (!searchRequest || searchRequest.destination !== 'communications' || communicationsQuery.isPending) return;
    if (communicationsQuery.isError) {
      clearSearchRequest();
      toast.error('Search could not open the record. Refresh the list and try again.');
      return;
    }
    const match = communications.find(record => record.id === searchRequest.id);
    if (match) {
      setSearch('');
      setChannelFilter('all');
      setDirectionFilter('all');
      setSelectedCommunication(match);
      clearSearchRequest();
      return;
    }
    if (communicationsQuery.hasNextPage && !communicationsQuery.isFetchingNextPage) void communicationsQuery.fetchNextPage();
    else if (!communicationsQuery.hasNextPage) {
      setSearch(searchRequest.title);
      clearSearchRequest();
    }
  }, [searchRequest, clearSearchRequest, communicationsQuery, communications]);
  const clients = (clientsQuery.data?.pages.flatMap(page => page) ?? []) as ClientRow[];
  const matters = (mattersQuery.data?.pages.flatMap(page => page) ?? []) as MatterRow[];
  const visible = communications.filter(row => {
    const matchesSearch = [row.subject ?? '', row.body ?? '', row.channel, row.direction, row.client_name ?? '', row.matter_title ?? '', row.matter_reference ?? ''].join(' ').toLowerCase().includes(search.trim().toLowerCase());
    const matchesChannel = channelFilter === 'all' || row.channel === channelFilter;
    const matchesDirection = directionFilter === 'all' || (directionFilter === 'internal' ? row.channel === 'internal_note' : row.direction === directionFilter && row.channel !== 'internal_note');
    const matchesDate = isWithinLocalDateRange(row.occurred_at, fromDate || undefined, toDate || undefined, zone);
    return matchesSearch && matchesChannel && matchesDirection && matchesDate;
  }).sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());
  const clientMatters = matters.filter(matter => matter.client_id === clientId);
  const filteredClients = clients.filter(client => client.name.toLowerCase().includes(clientSearch.trim().toLowerCase()));

  const mutation = useMutation({
    mutationFn: () => {
      if (!clientId) throw new Error('Choose the client this activity relates to.');
      if (!body.trim()) throw new Error('Enter the communication details.');
      const occurred = new Date(deadlineInstant(occurredAt, zone));
      if (!Number.isFinite(occurred.getTime())) throw new Error('Enter a valid date and time for this activity.');
      return addActivity({ data: {
        firmId,
        clientId,
        matterId,
        channel,
        direction,
        subject,
        body,
        occurredAt: occurred.toISOString(),
      } });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'communications'] }),
        queryClient.invalidateQueries({ queryKey: ['crm', firmId] }),
        queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'dashboard'] }),
      ]);
      setShowEditor(false);
      setClientSearch('');
      setClientId('');
      setMatterId('');
      setChannel('internal_note');
      setDirection('outbound');
      setSubject('');
      setBody('');
      setOccurredAt(localDateTimeInput());
      toast.success('Communication activity recorded.');
    },
    onError: error => toast.error(error.message),
  });

  if (!firm) return <FirmOnboarding />;

  const openEditor = () => {
    setClientSearch('');
    setClientId('');
    setMatterId('');
    setChannel('internal_note');
    setDirection('outbound');
    setSubject('');
    setBody('');
    setOccurredAt(localDateTimeInput());
    setShowEditor(true);
  };

  const internalCount = communications.filter(row => row.channel === 'internal_note').length;
  const emailCount = communications.filter(row => row.channel === 'email').length;
  const callCount = communications.filter(row => row.channel === 'phone').length;

  return <>
    <PageHeading eyebrow="CLIENT COMMUNICATIONS" title="Communications" subtitle={`Times in ${zone}`}>
      <Button size="sm" variant="outline" disabled={!visible.length} onClick={() => downloadCsv(visible)}><Download size={14}/> Export CSV</Button>
      <Button size="sm" onClick={openEditor}><Plus size={14}/> Log activity</Button>
    </PageHeading>
    <div className="notice-band">Activity register only · LegalOS does not yet send or receive email, make calls or synchronise calendars.</div>
    <div className="stats-row communication-stats">
      <div className="stat"><div className="stat-label">Records loaded</div><div className="stat-number">{communications.length}</div><div className="stat-comparison"><span>{communicationsQuery.hasNextPage ? 'More records available' : 'Loaded firm records'}</span></div></div>
      <div className="stat"><div className="stat-label">Internal notes loaded</div><div className="stat-number">{internalCount}</div></div>
      <div className="stat"><div className="stat-label">Email records loaded</div><div className="stat-number">{emailCount}</div></div>
      <div className="stat"><div className="stat-label">Call records loaded</div><div className="stat-number">{callCount}</div></div>
    </div>
    <div className="filter-bar communication-filters">
      <div className="directory-search"><Search size={14}/><input className="field" aria-label="Search communications" placeholder="Search subject, details, client or matter…" value={search} onChange={event => setSearch(event.target.value)}/></div>
      <select className="select-field" aria-label="Filter communication type" value={channelFilter} onChange={event => setChannelFilter(event.target.value)}>
        <option value="all">All activity types</option><option value="internal_note">Internal notes</option><option value="email">Emails</option><option value="phone">Phone calls</option><option value="meeting">Meetings</option><option value="other">Other</option>
      </select>
      <select className="select-field" aria-label="Filter communication direction" value={directionFilter} onChange={event => setDirectionFilter(event.target.value)}>
        <option value="all">All directions</option><option value="inbound">Incoming</option><option value="outbound">Outgoing</option><option value="internal">Internal</option>
      </select>
      <label className="text-sm">From <input className="field" aria-label="Communications from date" type="date" value={fromDate} max={toDate || undefined} onChange={event => setFromDate(event.target.value)}/></label>
      <label className="text-sm">To <input className="field" aria-label="Communications to date" type="date" value={toDate} min={fromDate || undefined} onChange={event => setToDate(event.target.value)}/></label>
      {(fromDate || toDate) && <Button size="sm" variant="ghost" onClick={() => { setFromDate(''); setToDate(''); }}>Clear dates</Button>}
    </div>
    {communicationsQuery.isPending ? <p role="status">Loading communications…</p> : communicationsQuery.error ? <div className="notice-band" role="alert">{communicationsQuery.error.message}</div> : visible.length ? <>
      <div className="communication-record-list">
        {visible.map(row => {
          const typeIcon = row.channel === 'internal_note' ? <FileText size={15}/> : row.channel === 'email' ? <Mail size={15}/> : row.channel === 'phone' ? <Phone size={15}/> : <MessageSquare size={15}/>;
          return <article className="communication-record" key={row.id}>
            <div className="communication-record-header"><div className="communication-record-type">{typeIcon}<strong>{channelLabel(row.channel)}</strong><Status value={row.channel === 'internal_note' ? 'Internal' : row.direction}/></div><time>{dateLabel(row.occurred_at, zone)}</time></div>
            <h3><button type="button" className="communication-record-open" onClick={() => setSelectedCommunication(row)} aria-label={`Open ${row.subject || channelLabel(row.channel)} details`}>{row.subject || (row.channel === 'internal_note' ? 'Internal note' : channelLabel(row.channel))}<span>View record <span aria-hidden="true">↗</span></span></button></h3>
            <p>{row.body || 'No details recorded.'}</p>
            <div className="communication-record-context"><span>{row.client_name ?? (row.client_id ? 'Client record unavailable' : 'No client linked')}</span><span>{row.matter_id ? `${row.matter_reference ? row.matter_reference + ' · ' : ''}${row.matter_title ?? 'Matter record unavailable'}` : 'General client activity'}</span></div>
          </article>;
        })}
      </div>
      <div className="live-records-pagination" aria-live="polite"><span>Showing {visible.length} of {communications.length} loaded records · {totalCommunicationRecords} total{communicationsQuery.hasNextPage ? ' · more available' : ''}</span>{communicationsQuery.hasNextPage && <Button size="sm" variant="outline" disabled={communicationsQuery.isFetchingNextPage} onClick={() => communicationsQuery.fetchNextPage()}>{communicationsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 records'}</Button>}</div>
    </> : <div className="empty-state"><MessageSquare size={26}/><h2>{communications.length ? 'No matching activity' : 'No communications recorded yet'}</h2>{communications.length ? <Button size="sm" variant="outline" onClick={() => { setSearch(''); setChannelFilter('all'); setDirectionFilter('all'); setFromDate(''); setToDate(''); }}>Clear filters</Button> : <Button size="sm" onClick={openEditor}><Plus size={14}/> Log first activity</Button>}</div>}
    {selectedCommunication && <Modal title={selectedCommunication.subject || channelLabel(selectedCommunication.channel)} onClose={() => setSelectedCommunication(null)}>
      <dl className="detail-list">
        <div><dt>Type</dt><dd>{channelLabel(selectedCommunication.channel)}</dd></div>
        <div><dt>Direction</dt><dd>{selectedCommunication.channel === 'internal_note' ? 'Internal' : channelLabel(selectedCommunication.direction)}</dd></div>
        <div><dt>Date</dt><dd>{dateLabel(selectedCommunication.occurred_at, zone)}</dd></div>
        <div><dt>Client</dt><dd>{selectedCommunication.client_name ?? 'No client linked'}</dd></div>
        <div><dt>Matter</dt><dd>{selectedCommunication.matter_id ? (selectedCommunication.matter_reference ? selectedCommunication.matter_reference + ' · ' : '') + (selectedCommunication.matter_title ?? 'Matter record unavailable') : 'General client activity'}</dd></div>
      </dl>
      <div className="communication-detail-body">{selectedCommunication.body || 'No details recorded.'}</div>
    </Modal>}
    {showEditor && <div className="overlay" onClick={() => !mutation.isPending && setShowEditor(false)}>
      <div className="dialog-panel dialog-wide" role="dialog" aria-modal="true" aria-label="Log communication activity" onClick={event => event.stopPropagation()}>
        <div className="dialog-header"><h2>Log communication activity</h2><Button size="icon" variant="ghost" disabled={mutation.isPending} onClick={() => setShowEditor(false)} aria-label="Close"><X/></Button></div>
        <p className="sample-note">This creates a firm activity record. It does not send email or connect to a phone system.</p>
        <form className="form-stack" onSubmit={event => { event.preventDefault(); mutation.mutate(); }}>
          <label>Find client<input className="field" value={clientSearch} onChange={event => setClientSearch(event.target.value)} placeholder="Search client name…"/></label>
          {clientsQuery.isPending ? <p role="status">Loading client records…</p> : clientsQuery.error ? <p role="alert">{clientsQuery.error.message}</p> : null}
          <label>Client<select required disabled={clientsQuery.isPending || !!clientsQuery.error} className="select-field" value={clientId} onChange={event => { setClientId(event.target.value); setMatterId(''); }}><option value="">Choose a client</option>{filteredClients.map(client => <option key={client.id} value={client.id}>{client.name} · {client.status}</option>)}</select></label>
          {clientsQuery.hasNextPage && <Button type="button" size="sm" variant="outline" disabled={clientsQuery.isFetchingNextPage} onClick={() => clientsQuery.fetchNextPage()}>{clientsQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 clients'}</Button>}
          {mattersQuery.isPending ? <p role="status">Loading matter records…</p> : mattersQuery.error ? <p role="alert">{mattersQuery.error.message}</p> : null}
          <label>Related matter (optional)<select className="select-field" value={matterId} onChange={event => setMatterId(event.target.value)} disabled={!clientId || mattersQuery.isPending || !!mattersQuery.error}><option value="">General client activity</option>{clientMatters.map(matter => <option key={matter.id} value={matter.id}>{matter.reference ? matter.reference + ' · ' : ''}{matter.title}</option>)}</select></label>
          {mattersQuery.hasNextPage && <Button type="button" size="sm" variant="outline" disabled={mattersQuery.isFetchingNextPage} onClick={() => mattersQuery.fetchNextPage()}>{mattersQuery.isFetchingNextPage ? 'Loading…' : 'Load next 100 matters'}</Button>}
          <label>Activity type<select className="select-field" value={channel} onChange={event => setChannel(event.target.value as Channel)}><option value="internal_note">Internal note</option><option value="email">Email record</option><option value="phone">Phone call</option><option value="meeting">Meeting</option><option value="other">Other</option></select></label>
          {channel !== 'internal_note' && <label>Direction<select className="select-field" value={direction} onChange={event => setDirection(event.target.value as 'inbound' | 'outbound')}><option value="outbound">Outgoing</option><option value="inbound">Incoming</option></select></label>}
          <label>Date and time ({zone})<input className="field" type="datetime-local" required value={occurredAt} onChange={event => setOccurredAt(event.target.value)}/></label>
          <label>Subject (optional)<input className="field" maxLength={200} value={subject} onChange={event => setSubject(event.target.value)} placeholder="e.g. Initial instructions call"/></label>
          <label>Details<textarea className="field" rows={5} required maxLength={10000} value={body} onChange={event => setBody(event.target.value)} placeholder="Record the discussion, correspondence summary or agreed next steps…"/></label>
          <div className="heading-actions"><Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setShowEditor(false)}>Cancel</Button><Button type="submit" disabled={mutation.isPending || !clientId || !body.trim()}>{mutation.isPending ? 'Saving…' : 'Save activity'}</Button></div>
        </form>
      </div>
    </div>}
  </>;
}
