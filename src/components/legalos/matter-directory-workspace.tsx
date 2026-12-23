import { Link } from '@tanstack/react-router';
import { matterView } from './register-views';
import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { BriefcaseBusiness, Download, Eye, Plus, Search, ShieldCheck, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { ClientMatterWorkspace } from '@/components/legalos/client-matter-workspace';
import { useFirm } from '@/components/legalos/firm-context';
import { getFirmMatterDirectory, getFirmSettings, getMembers, getMatterAccess, getMatterAccessActivity, setMatterAccess } from '@/lib/legalos/firm.functions';
import { buildCrmCsv } from '@/lib/legalos/crm-utils';
import { Modal, PageHeading, Status } from '@/components/legalos/primitives';
import { FirmOnboarding } from '@/components/legalos/firm-settings';
import { useGlobalSearchRequest } from '@/components/legalos/global-search-context';
import { createClientMatter, getAccessibleMatter, getExistingClientMatters, getMatterCreationClients } from '@/lib/legalos/crm.functions';

const PAGE_SIZE = 100;
type MatterRecord = {
  id: string; client_id: string | null; reference: string | null; title: string;
  practice_area: string | null; status: string; responsible_user_id: string | null; is_restricted: boolean;
  opened_on: string | null; created_at: string;
};
type MemberRecord = { user_id: string; role: string; full_name: string | null; email: string | null };

const titleCase = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const dateLabel = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(value + (value.length === 10 ? 'T00:00:00' : ''));
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
};

export function MatterDirectoryWorkspace() {
  const { firm, userId, role } = useFirm();
  const queryClient = useQueryClient();
  const canCreateMatter = role === 'owner' || role === 'solicitor';
  const { openRecord, request: searchRequest, clearRequest: clearSearchRequest } = useGlobalSearchRequest();
  const getDirectory = useServerFn(getFirmMatterDirectory);
  const getSettings = useServerFn(getFirmSettings);
  const getClients = useServerFn(getMatterCreationClients);
  const createMatter = useServerFn(createClientMatter);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [responsibleFilter, setResponsibleFilter] = useState('all');
  const [openOnly, setOpenOnly] = useState(true);
  const [selectedMatterId, setSelectedMatterId] = useState<string | null>(null);
  const [selectedMatterTab, setSelectedMatterTab] = useState<'overview' | 'preparation' | 'dates' | 'people' | 'tasks' | 'documents' | 'activity' | 'billing' | 'time'>('overview');
  const [createOpen, setCreateOpen] = useState(false);
  const [createClientId, setCreateClientId] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createReference, setCreateReference] = useState('');
  const [createPracticeArea, setCreatePracticeArea] = useState('');
  const [createStatus, setCreateStatus] = useState<'new' | 'in_progress' | 'awaiting_client'>('new');
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);
  const firmId = firm?.id ?? '';
  const [serverSearch, setServerSearch] = useState('');
  const settingsQuery = useQuery({
    queryKey: ['firm', firmId, 'settings'],
    queryFn: () => getSettings({ data: { firmId } }),
    enabled: !!firmId && role === 'owner',
    staleTime: 15_000,
  });
  const configuredMatterStatus = settingsQuery.data?.practice?.['defaultMatterStatus'];
  const defaultMatterStatus: 'new' | 'in_progress' | 'awaiting_client' =
    configuredMatterStatus === 'in_progress' || configuredMatterStatus === 'awaiting_client'
      ? configuredMatterStatus
      : 'new';
  const configuredPracticeAreas = settingsQuery.data?.practice?.['practiceAreas'];
  const practiceAreaOptions = typeof configuredPracticeAreas === 'string'
    ? configuredPracticeAreas.split(/\r?\n/).map(area => area.trim()).filter(Boolean)
    : [];
  const [clientSearch, setClientSearch] = useState('');
  const [clientTerm, setClientTerm] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setClientTerm(clientSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [clientSearch]);
  const clientChoicesQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'matter-creation-clients', clientTerm],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getClients({ data: { firmId, offset: pageParam, search: clientTerm } }),
    getNextPageParam: (page, pages) => page.length === 50 ? pages.length * 50 : undefined,
    enabled: !!firmId && canCreateMatter && createOpen && clientTerm === clientSearch.trim(),
  });
  const clientChoices = clientChoicesQuery.data?.pages.flat() ?? [];
  const clientChoice = clientChoices.find(client => client.id === createClientId);
  const getExisting = useServerFn(getExistingClientMatters);
  const existing = useQuery({
    queryKey: ['firm', firmId, 'existing-matters', createClientId],
    queryFn: () => getExisting({ data: { firmId, clientId: createClientId } }),
    enabled: !!firmId && createOpen && !!clientChoice,
  });
  const selectedClient = clientChoice && existing.isSuccess && !existing.isFetching
    ? { ...clientChoice, existingMatters: existing.data } : undefined;

  useEffect(() => { const timeout = window.setTimeout(() => setServerSearch(search.trim()), 300); return () => window.clearTimeout(timeout); }, [search]);
  const query = useInfiniteQuery({
    queryKey: ['firm', firmId, 'matter-directory', serverSearch, statusFilter, responsibleFilter, openOnly],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getDirectory({ data: { firmId, offset: pageParam, limit: PAGE_SIZE, search: serverSearch, status: statusFilter === 'all' ? undefined : statusFilter as 'new' | 'in_progress' | 'awaiting_client' | 'in_review' | 'closed', responsible: responsibleFilter === 'all' ? undefined : responsibleFilter, openOnly } }),
    getNextPageParam: (lastPage, pages) => lastPage.matters.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firmId,
    placeholderData: previous => previous,
  });

  const createMatterMutation = useMutation({
    mutationFn: () => {
      if (!selectedClient) throw new Error('Select a client before creating a matter.');
      if (selectedClient?.existingMatters.length && !duplicateConfirmed) throw new Error('Review the existing matters and confirm that this is a separate matter.');
      return createMatter({ data: { firmId, clientId: createClientId, title: createTitle, reference: createReference, practiceArea: createPracticeArea, status: createStatus, responsibleUserId: userId ?? '', confirmExistingMatter: duplicateConfirmed } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matter-directory'] });
      await queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matter-creation-clients'] });
      setCreateOpen(false); setCreateClientId(''); setCreateTitle(''); setCreateReference(''); setCreatePracticeArea(''); setCreateStatus(defaultMatterStatus); setDuplicateConfirmed(false);
      toast.success('Matter created and linked to the selected client.');
    },
  });
  const openCreateModal = () => {
    createMatterMutation.reset();
    setCreateClientId(''); setCreateTitle(''); setCreateReference(''); setCreatePracticeArea(''); setCreateStatus(defaultMatterStatus); setDuplicateConfirmed(false);
    setClientSearch(''); setClientTerm(''); setCreateOpen(true);
  };
  const pages = useMemo(() => query.data?.pages ?? [], [query.data]);
  const matters = pages.flatMap(page => page.matters) as MatterRecord[];
  useEffect(() => {
    if (searchRequest?.destination !== 'matters') return;
    setSelectedMatterTab(searchRequest.tab ?? 'overview');
    setSelectedMatterId(searchRequest.id);
    clearSearchRequest();
  }, [searchRequest, clearSearchRequest]);
  const lookup = useServerFn(getAccessibleMatter);
  const listed = matters.find(matter => matter.id === selectedMatterId);
  const detail = useQuery({
    queryKey: ['firm', firmId, 'matter-by-id', selectedMatterId],
    queryFn: () => lookup({ data: { firmId, id: selectedMatterId! } }),
    enabled: !!firmId && !!selectedMatterId && !listed,
  });
  const total = pages[0]?.total ?? 0;
  const clients = useMemo(() => new Map(pages.flatMap(page => page.clients).map(client => [client.id, client.name] as const)), [pages]);
  const members = useMemo(() => new Map((pages[0]?.members ?? []).map((member: MemberRecord) => [member.user_id, member.full_name || member.email || member.role] as const)), [pages]);
  const visible = matters.filter(matter => {
    const clientName = matter.client_id ? clients.get(matter.client_id) ?? '' : 'No client linked';
    const responsible = matter.responsible_user_id ? members.get(matter.responsible_user_id) ?? '' : '';
    const matchesSearch = [matter.title, matter.reference ?? '', matter.practice_area ?? '', clientName, responsible, matter.id]
      .join(' ').toLowerCase().includes(search.trim().toLowerCase());
    return matchesSearch && (statusFilter === 'all' || matter.status === statusFilter);
  });

  const exportVisible = () => {
    const csv = buildCrmCsv(
      ['Matter', 'Reference', 'Client', 'Practice area', 'Status', 'Responsible', 'Opened'],
      visible.map(matter => [
        matter.title, matter.reference, matter.client_id ? clients.get(matter.client_id) ?? 'Client unavailable' : 'No client linked',
        matter.practice_area, matter.status, matter.responsible_user_id ? members.get(matter.responsible_user_id) ?? 'Firm member' : 'Unassigned',
        matter.opened_on,
      ]),
    );
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'legalos-matters.csv'; link.click();
    URL.revokeObjectURL(url);
  };

  if (!firm) return <FirmOnboarding/>;
  if (selectedMatterId) {
    const selectedMatter = listed ?? detail.data;
    if (selectedMatter && selectedMatter.client_id) return <div className="matter-directory-detail">
      <div className="profile-back"><Button size="sm" variant="ghost" onClick={() => setSelectedMatterId(null)}>← Back to all matters</Button></div>
      <>{role === 'owner' && <MatterAccessPanel firmId={firmId} matterId={selectedMatter.id}/>}<ClientMatterWorkspace clientId={selectedMatter.client_id} matterId={selectedMatter.id} initialTab={selectedMatterTab}/></>
    </div>;
    if (!selectedMatter) return <div className="matter-directory-detail"><div className="profile-back"><Button size="sm" variant="ghost" onClick={() => setSelectedMatterId(null)}>← Back to all matters</Button></div><div className="notice-band">{detail.isPending ? 'Loading matter…' : detail.isError ? <Button onClick={() => detail.refetch()}>Retry loading matter</Button> : 'This matter is no longer available to your account.'}</div></div>;
    return <div className="matter-directory-detail"><div className="profile-back"><Button size="sm" variant="ghost" onClick={() => setSelectedMatterId(null)}>← Back to all matters</Button></div>{role === 'owner' && <MatterAccessPanel firmId={firmId} matterId={selectedMatter.id}/>}<div className="notice-band">This matter has no linked client record. A dedicated workspace requires a client relationship first.</div></div>;
  }

  return <>
    <PageHeading eyebrow="MATTER MANAGEMENT" title="Matters" subtitle={firm.name}>
      {canCreateMatter && <Button size="sm" onClick={openCreateModal}><Plus size={14}/> Create matter</Button>}
      <Button size="sm" variant="outline" onClick={exportVisible} disabled={!visible.length}><Download size={14}/> Export CSV</Button>
    </PageHeading>
    {createOpen && <Modal title="Create a matter" onClose={() => setCreateOpen(false)} wide>
      <form className="form-stack" onSubmit={event => { event.preventDefault(); createMatterMutation.mutate(); }}>
        <p className="muted-copy">Every matter must belong to an existing client. Select the client first; you cannot create an unlinked matter here.</p>
        <label>Find client<input className="field" maxLength={200} placeholder="Name, email or phone (2+ characters)" value={clientSearch} onChange={event => {
          setClientSearch(event.target.value); setCreateClientId(''); setDuplicateConfirmed(false);
        }}/></label>
        {clientSearch.trim() !== clientTerm || clientChoicesQuery.isPending ? <p role="status">Loading clients…</p> : clientChoicesQuery.error ? <div className="notice-band" role="alert">{clientChoicesQuery.error.message}</div> : clientChoices.length === 0 ? <div className="notice-band">No matching clients. Try another search or add a client first.</div> : <label>Client<select required className="select-field" value={createClientId} onChange={event => { setCreateClientId(event.target.value); setDuplicateConfirmed(false); createMatterMutation.reset(); }}><option value="">Select an existing client</option>{clientChoices.map(client => <option key={client.id} value={client.id}>{client.name}{client.email ? ' · ' + client.email : ''}</option>)}</select></label>}
        {clientChoicesQuery.hasNextPage && <Button type="button" disabled={clientChoicesQuery.isFetching} onClick={() => clientChoicesQuery.fetchNextPage()}>Load more clients</Button>}
        {clientChoice && !selectedClient && (existing.isError ? <Button type="button" onClick={() => existing.refetch()}>Retry checking matters</Button> : <p role="status">Checking existing matters…</p>)}
        {selectedClient?.existingMatters.length ? <div className="notice-band" role="group" aria-label="Existing matters confirmation">
          <strong>{selectedClient.name} has {selectedClient.existingMatters.length}{selectedClient.existingMatters.length === 50 ? '+' : ''} matter{selectedClient.existingMatters.length === 1 ? '' : 's'}.</strong>
          <p>Check whether this work belongs in an existing matter. Only continue if this is a genuinely separate legal engagement.</p>
          <ul className="mt-2 list-disc pl-5">{selectedClient.existingMatters.map(matter => <li key={matter.id}>{matter.title}{matter.reference ? ' · ' + matter.reference : ''} · {titleCase(matter.status)}</li>)}</ul>
          <label className="inline-check mt-3"><input type="checkbox" checked={duplicateConfirmed} onChange={event => setDuplicateConfirmed(event.target.checked)}/> I have reviewed the existing matters and understand this will create an additional matter for this client.</label>
        </div> : null}
        <label>Matter name<input className="field" required maxLength={200} value={createTitle} onChange={event => setCreateTitle(event.target.value)} placeholder="e.g. Police interview and charge matter"/></label>
        <label>Matter reference<input className="field" maxLength={80} value={createReference} onChange={event => setCreateReference(event.target.value)} placeholder="Optional matter number"/></label>
        <label>Matter status<select className="select-field" value={createStatus} onChange={event => setCreateStatus(event.target.value as typeof createStatus)}><option value="new">New</option><option value="in_progress">In progress</option><option value="awaiting_client">Awaiting client</option></select><small className="text-muted-foreground">{role === 'owner' ? 'Preselected from your firm’s Practice configuration. You can change it for this matter.' : 'Firm practice defaults are managed by an owner. Choose the appropriate status for this matter.'}</small></label>
        <label>Practice area<input className="field" list="legalos-firm-practice-areas" maxLength={120} value={createPracticeArea} onChange={event => setCreatePracticeArea(event.target.value)} placeholder="e.g. Criminal defence"/><datalist id="legalos-firm-practice-areas">{practiceAreaOptions.map(area => <option key={area} value={area}/>)}</datalist></label>
        {createMatterMutation.error && <div role="alert" className="notice-band">{createMatterMutation.error.message}</div>}
        {createMatterMutation.isSuccess && <p role="status" className="success-text">Matter created.</p>}
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit" disabled={!selectedClient || !createTitle.trim() || createMatterMutation.isPending || (!!selectedClient?.existingMatters.length && !duplicateConfirmed)}>{createMatterMutation.isPending ? 'Creating…' : selectedClient?.existingMatters.length ? 'Create additional matter' : 'Create matter'}</Button></div>
      </form>
    </Modal>}
    <div className="stats-row matter-directory-stats">
      <div className="stat"><div className="stat-label">Matching matters</div><div className="stat-number">{total}</div></div>
      <div className="stat"><div className="stat-label">Open matters</div><div className="stat-number">{pages[0]?.counts?.open ?? 0}</div></div>
      <div className="stat"><div className="stat-label">Awaiting client</div><div className="stat-number">{pages[0]?.counts?.awaitingClient ?? 0}</div></div>
      <div className="stat"><div className="stat-label">In review</div><div className="stat-number">{pages[0]?.counts?.inReview ?? 0}</div></div>
    </div>
    <div className="register-browse" role="group" aria-label="Filter matters by status">
      {['open','new','in_progress','awaiting_client','in_review','closed','all'].map(view =>
        <button key={view} aria-pressed={(openOnly ? 'open' : statusFilter) === view}
          onClick={() => {
            const next = matterView(view);
            setStatusFilter(next.status);
            setOpenOnly(next.openOnly);
          }}>{view === 'all' ? 'All matters' : view === 'open' ? 'All open' : titleCase(view)}</button>)}
    </div>
    <div className="filter-bar matter-directory-filters">
      <div className="directory-search"><Search size={14}/><input className="field" aria-label="Search matters" placeholder="Search matter, reference, practice area or client…" value={search} onChange={event => setSearch(event.target.value)}/></div>
      <select className="select-field" aria-label="Filter matters by responsible solicitor" value={responsibleFilter} onChange={event => setResponsibleFilter(event.target.value)}>
        <option value="all">Everyone</option>
        {userId && <option value={userId}>My matters</option>}
        <option value="unassigned">Unassigned</option>
        {(pages[0]?.members ?? []).filter((member: MemberRecord) => member.user_id !== userId && member.role !== 'staff').map((member: MemberRecord) => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || member.role}</option>)}
      </select>

    </div>
    {query.isPending ? <div className="notice-band">Loading firm matters…</div> : query.error ? <div className="notice-band" role="alert">{query.error.message}</div> : visible.length ? <>
      <div className="table-wrap record-directory">
        <table className="data-table">
          <thead><tr><th>Matter</th><th>Client</th><th>Practice area</th><th>Responsible</th><th>Status</th><th>Opened</th><th/></tr></thead>
          <tbody>{visible.map(matter => <tr key={matter.id}>
            <td><div className="table-name">{matter.title} {matter.is_restricted && <span className="status-pill status-pill-warning"><ShieldAlert size={12}/> Restricted</span>}</div><div className="table-subtext mono">{matter.reference || matter.id.slice(0, 8)}</div></td>
            <td data-label="Client">{matter.client_id && clients.has(matter.client_id)
              ? <Link className="text-link" to="/clients" onClick={() => openRecord({ id: matter.client_id!, title: clients.get(matter.client_id!)!, kind: 'Client', destination: 'clients' })}>{clients.get(matter.client_id)}</Link>
              : matter.client_id ? 'Client unavailable' : 'No client linked'}</td>
            <td data-label="Practice area">{matter.practice_area || '—'}</td>
            <td data-label="Responsible">{matter.responsible_user_id ? members.get(matter.responsible_user_id) ?? 'Firm member' : 'Unassigned'}</td>
            <td data-label="Status"><Status value={titleCase(matter.status)}/></td>
            <td data-label="Opened" className="mono">{dateLabel(matter.opened_on)}</td>
            <td>{matter.client_id && clients.has(matter.client_id) && <Button size="sm" variant="ghost" onClick={() => { setSelectedMatterTab('overview'); setSelectedMatterId(matter.id); }}><Eye size={14}/> Open matter</Button>}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="live-records-pagination" aria-live="polite">
        <span>{matters.length} of {total} matters shown</span>
        {query.hasNextPage && <Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load next 100 matters'}</Button>}
      </div>
    </> : <div className="empty-state">
      <BriefcaseBusiness className="mx-auto"/><h2>{statusFilter === 'closed' ? 'No closed matters match' : 'No matching matters'}</h2>
      {search || responsibleFilter !== 'all' || openOnly || statusFilter !== 'all' ? (
        <Button size="sm" variant="outline" onClick={() => {
          setSearch(''); setResponsibleFilter('all'); setOpenOnly(false); setStatusFilter('all');
        }}>Show all matters</Button>
      ) : <p>Open a matter from an existing client profile to see it here.</p>}
      {query.hasNextPage && <Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>Load next 100 matters</Button>}
    </div>}
  </>;
}


function MatterAccessPanel({ firmId, matterId }: { firmId: string; matterId: string }) {
  const client = useQueryClient();
  const getAccess = useServerFn(getMatterAccess);
  const getTeam = useServerFn(getMembers);
  const getHistory = useServerFn(getMatterAccessActivity);
  const saveAccess = useServerFn(setMatterAccess);
  const [restricted, setRestricted] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const access = useQuery({
    queryKey: ['firm', firmId, 'matter-access', matterId],
    queryFn: () => getAccess({ data: { firmId, matterId } }),
    enabled: !!firmId && !!matterId,
  });
  const history = useQuery({
    queryKey: ['firm', firmId, 'matter-access-history', matterId],
    queryFn: () => getHistory({ data: { firmId, matterId } }),
    enabled: !!firmId && !!matterId,
  });
  const team = useQuery({
    queryKey: ['firm', firmId, 'members'],
    queryFn: () => getTeam({ data: { firmId } }),
    enabled: !!firmId,
  });
  useEffect(() => {
    if (!access.data) return;
    setRestricted(access.data.isRestricted);
    setSelectedUsers(access.data.userIds);
  }, [access.data]);
  const save = useMutation({
    mutationFn: () => saveAccess({ data: { firmId, matterId, restricted, userIds: restricted ? selectedUsers : [] } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['firm', firmId, 'matter-access', matterId] });
      await client.invalidateQueries({ queryKey: ['firm', firmId, 'matter-access-history', matterId] });
      await client.invalidateQueries({ queryKey: ['firm', firmId, 'matter-directory'] });
    },
  });
  const activeMembers = (team.data ?? []).filter(member => member.status === 'active' && member.role !== 'owner');
  const dirty = !!access.data && (restricted !== access.data.isRestricted ||
    [...selectedUsers].sort().join('|') !== [...access.data.userIds].sort().join('|'));
  return <details className="matter-access-panel">
    <summary>Manage matter access · {access.isPending ? 'Checking…' : access.error ? 'Access unavailable' : access.data?.isRestricted ? 'Ethical wall active' : 'All active firm members'}{dirty && ' · Unsaved changes'}</summary>
    <div className="matter-access-heading">
      <div><div className="eyebrow">CONFIDENTIALITY</div><h2><ShieldCheck size={17}/> Matter access</h2><p>Restrict this matter to selected team members and firm owners.</p></div>
      {access.data?.isRestricted && <span className="status-pill status-pill-warning"><ShieldAlert size={12}/> Ethical wall active</span>}
    </div>
    {access.isPending || team.isPending ? <p className="muted-copy">Loading access settings…</p> : access.error || team.error ? <div className="notice-band" role="alert">{access.error?.message || team.error?.message}</div> : <>
      <label className="inline-check matter-restriction-toggle">
        <input type="checkbox" checked={restricted} onChange={event => setRestricted(event.target.checked)}/>
        Restrict access to authorised members
      </label>
      {restricted && <div className="matter-access-members">
        <p className="muted-copy">Firm owners always retain access. Select the other active members who can work on this matter.</p>
        {activeMembers.map(member => <label key={member.user_id} className="matter-access-member">
          <input type="checkbox" checked={selectedUsers.includes(member.user_id)}
            onChange={event => setSelectedUsers(current => event.target.checked
              ? [...current, member.user_id]
              : current.filter(id => id !== member.user_id))}/>
          <span><strong>{member.full_name || member.email || 'Team member'}</strong><small>{member.email || member.role} · {member.role}</small></span>
        </label>)}
      </div>}
      <div className="matter-access-actions">
        <span className="muted-copy">{restricted ? (selectedUsers.length ? selectedUsers.length + ' authorised member(s), plus firm owners' : 'Firm owners only') : 'All active firm members can access this matter'}</span>
        <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? 'Saving…' : 'Save access'}
        </Button>
      </div>
      {save.error && <p role="alert" className="error-text">{save.error.message}</p>}
      {save.isSuccess && <p role="status" className="success-text">Matter access updated.</p>}
      <div className="matter-access-history">
        <h3>Access history</h3>
        {history.isPending ? <p className="muted-copy">Loading access history…</p>
          : history.error ? <p role="alert" className="error-text">{history.error.message}</p>
          : history.data?.length ? <div className="matter-access-history-list">
            {history.data.map(event => <article key={event.id}>
              <div><strong>{event.action_label}</strong><span>{event.summary}</span></div>
              <small>{event.actor_name} · {new Date(event.created_at).toLocaleString('en-AU', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
            </article>)}
          </div> : <p className="muted-copy">No access changes recorded.</p>}
      </div>
    </>}
  </details>;
}
