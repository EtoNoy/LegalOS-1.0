import { useGlobalSearchRequest } from './global-search-context';
import { RelatedMatter } from './client-matter-finder';
import { useScheduleZone } from './schedule-zone';
import { ClientFees } from './client-fees';
import { deadlineInstant } from '@/lib/legalos/scheduling';
import { refreshTaskViews } from '@/lib/legalos/task-refresh';
import { useEffect, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, CalendarClock, CheckCircle2, Download, FileText, Mail, MessageSquare, Pencil, Phone, Plus, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PageHeading, Status, Modal } from '@/components/legalos/primitives';
import { useFirm } from '@/components/legalos/firm-context';
import { addClientActivity, addClientFollowUp, getClientActivityPage, getClientProfile, getCrmClientDocumentRegister, getCrmClientEnquiryHistory, getCrmClientFollowUpPage, setClientFollowUpCompleted } from '@/lib/legalos/crm.functions';
import { ClientContacts } from './client-contacts';
import { ClientMatterWorkspace } from '@/components/legalos/client-matter-workspace';
import { isTaskOverdue } from '@/lib/legalos/task-utils';
import { buildCrmCsv, parseLocalDateValue, type ClientActivityFilter } from '@/lib/legalos/crm-utils';


type Props = { clientId: string; backLabel?: string; onBack: () => void; onEdit: (client: Awaited<ReturnType<typeof getClientProfile>>['client']) => void };
type Matter = { id: string; reference: string | null; title: string; practice_area: string | null; status: string };
type Activity = { id: string; channel: string; direction: string; subject: string | null; body: string | null; occurred_at: string; matter_id: string | null };
type FollowUp = { matter_title?: string | null; updated_at: string; id: string; matter_id: string | null; title: string; due_at: string | null; completed: boolean; assignee_id: string | null };
const dateOnly = (value: string | null) => { const date = value ? parseLocalDateValue(value) : null; return date ? date.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' }) : 'No due date'; };

export function ClientProfile({ clientId, backLabel = 'Back to clients', onBack, onEdit }: Props) {
  const { openRecord } = useGlobalSearchRequest();
  const zone = useScheduleZone();
  const dateTime = (value: string) => new Date(value).toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
  const { firm, userId } = useFirm();
  const firmId = firm?.id ?? '';
  const queryClient = useQueryClient();
  const getProfile = useServerFn(getClientProfile);
  const getActivityPage = useServerFn(getClientActivityPage);
  const getClientDocuments = useServerFn(getCrmClientDocumentRegister);
  const getClientEnquiries = useServerFn(getCrmClientEnquiryHistory);
  const addActivity = useServerFn(addClientActivity);
  const addFollowUp = useServerFn(addClientFollowUp);
  const completeFollowUp = useServerFn(setClientFollowUpCompleted);
  const loadFollowUpPage = useServerFn(getCrmClientFollowUpPage);
  const [activeTab, setActiveTab] = useState<'overview' | 'matters' | 'documents' | 'activity' | 'followups' | 'contacts'>('overview');
  const [activityOpen, setActivityOpen] = useState(false);
  const [documentSearch, setDocumentSearch] = useState('');
  const [documentLookup, setDocumentLookup] = useState('');
  useEffect(() => { const timeout = window.setTimeout(() => setDocumentLookup(documentSearch.trim()), 300); return () => window.clearTimeout(timeout); }, [documentSearch]);
  const [activityType, setActivityType] = useState('internal_note');
  const [activityDirection, setActivityDirection] = useState('outbound');
  const [activitySubject, setActivitySubject] = useState('');
  const [activityBody, setActivityBody] = useState('');
  const [activityMatter, setActivityMatter] = useState('');
  const [activityOccurredAt, setActivityOccurredAt] = useState('');
  const activityZone = useScheduleZone(!!activityOccurredAt && activityOpen);
  const [activitySearch, setActivitySearch] = useState('');
  const [activityLookup, setActivityLookup] = useState('');
  useEffect(() => { const timeout = window.setTimeout(() => setActivityLookup(activitySearch.trim()), 300); return () => window.clearTimeout(timeout); }, [activitySearch]);
  const [activityFilter, setActivityFilter] = useState<ClientActivityFilter>('all');
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpMatter, setFollowUpMatter] = useState('');
  const [followUpDue, setFollowUpDue] = useState('');
  const [followUpAssignee, setFollowUpAssignee] = useState('');
  const draftZone = useScheduleZone(!!followUpDue);

  const profile = useQuery({
    queryKey: ['crm', firmId, 'client', clientId],
    queryFn: () => getProfile({ data: { firmId, clientId } }),
    enabled: !!firmId && !!clientId,
  });
  const activityPagesQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'client-activity', clientId, activityLookup, activityFilter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getActivityPage({ data: { firmId, clientId, offset: pageParam, limit: 100, search: activityLookup, channel: activityFilter } }),
    getNextPageParam: lastPage => lastPage.records.length && lastPage.offset + lastPage.records.length < lastPage.total ? lastPage.offset + lastPage.records.length : undefined,
    enabled: !!firmId && !!clientId && activeTab === 'activity',
  });
  const intakeQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'client-enquiry-history', clientId],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getClientEnquiries({ data: { firmId, clientId, offset: pageParam } }),
    getNextPageParam: lastPage => lastPage.records.length && lastPage.offset + lastPage.records.length < lastPage.total ? lastPage.offset + lastPage.records.length : undefined,
    enabled: !!firmId && !!clientId && activeTab === 'overview',
  });
  const intakeRecords = intakeQuery.data?.pages.flatMap(page => page.records) ?? [];
  const intakeTotal = intakeQuery.data?.pages[0]?.total ?? 0;
  const documentQuery = useInfiniteQuery({
    queryKey: ['crm', firmId, 'client-documents', clientId, documentLookup],
    initialPageParam: undefined as { createdAt: string; id: string } | undefined,
    queryFn: ({ pageParam }) => getClientDocuments({ data: { firmId, clientId, search: documentLookup, before: pageParam } }),
    getNextPageParam: lastPage => lastPage.nextCursor ?? undefined,
    enabled: !!firmId && !!clientId && activeTab === 'documents',
  });
  const documents = documentQuery.data?.pages.flatMap(page => page.records) ?? [];
  const documentTotal = documentQuery.data?.pages[0]?.total ?? 0;
  const documentSearchPending = documentSearch.trim() !== documentLookup;
  const data = profile.data;
  const matters = (data?.matters ?? []) as Matter[];
  const activities = (data?.communications ?? []) as Activity[];
  const activityRecords = (activityPagesQuery.data?.pages.flatMap(page => page.records) ?? []) as Activity[];
  const visibleActivities = activityRecords;
  const activitySearchPending = activitySearch.trim() !== activityLookup;
  const overallActivityTotal = data?.communicationCount ?? activities.length;
  const activityTotal = activityPagesQuery.data?.pages[0]?.total ?? 0;
  const followUpPages = useInfiniteQuery({ queryKey: ['crm', firmId, 'client-followups', clientId], initialPageParam: 0,
    queryFn: ({pageParam}) => loadFollowUpPage({data:{firmId,clientId,offset:pageParam}}),
    getNextPageParam: page => page.records.length && page.offset + page.records.length < page.total ? page.offset + page.records.length : undefined,
    enabled: !!firmId && !!clientId, refetchInterval: 60_000,
  });
  const followUps = followUpPages.data?.pages.flatMap(page => page.records) ?? [];
  const followUpCounts = followUpPages.data?.pages[0];
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'client', clientId] });
    await queryClient.invalidateQueries({ queryKey: ['crm', firmId] });
  };

  const activityMutation = useMutation({
    mutationFn: () => addActivity({ data: { firmId, clientId, matterId: activityMatter, channel: activityType as 'internal_note' | 'email' | 'phone' | 'meeting' | 'other', direction: activityDirection as 'inbound' | 'outbound', subject: activitySubject, body: activityBody, occurredAt: activityOccurredAt ? deadlineInstant(activityOccurredAt, activityZone) : undefined } }),
    onSuccess: async () => { await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'communications'] })]); setActivityOpen(false); setActivitySubject(''); setActivityBody(''); setActivityMatter(''); setActivityOccurredAt(''); toast.success(activityType === 'internal_note' ? 'Internal note saved.' : 'Activity recorded.'); },
    onError: (error) => toast.error(error.message),
  });
  const followUpMutation = useMutation({
    mutationFn: () => addFollowUp({ data: { firmId, clientId, matterId: followUpMatter, title: followUpTitle, dueAt: deadlineInstant(followUpDue, draftZone), assigneeId: followUpAssignee || undefined } }),
    onSuccess: async () => { await refreshTaskViews(queryClient, firmId); setFollowUpOpen(false); setFollowUpTitle(''); setFollowUpDue(''); setFollowUpMatter(''); setFollowUpAssignee(''); toast.success('Follow-up created.'); },
    onError: (error) => toast.error(error.message),
  });
  const completionMutation = useMutation({
    mutationFn: (item: FollowUp) => completeFollowUp({ data: { firmId, taskId: item.id, expectedUpdatedAt: item.updated_at, completed: !item.completed } }),
    onSettled: () => refreshTaskViews(queryClient, firmId),
    onError: (error) => toast.error(error.message),
  });

  const submitActivity = (event: FormEvent) => { event.preventDefault(); activityMutation.mutate(); };
  const exportActivities = () => {
    const rows = visibleActivities.map(item => [item.occurred_at, item.channel, item.direction, item.subject, item.body, matterName(item.matter_id)]);
    const csv = buildCrmCsv(['Occurred at', 'Type', 'Direction', 'Subject', 'Details', 'Matter'], rows);
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'legalos-client-activity.csv'; link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${visibleActivities.length} activity records.`);
  };
  const submitFollowUp = (event: FormEvent) => { event.preventDefault(); followUpMutation.mutate(); };

  if (profile.isPending) return <div role="status" className="notice-band">Loading client profile…</div>;
  if (profile.error || !data) return <div className="notice-band" role="alert">{profile.error?.message ?? 'Client profile unavailable.'}<Button size="sm" variant="outline" onClick={onBack}>{backLabel}</Button></div>;

  const client = data.client;
  const matterName = (id: string | null) => id ? matters.find(matter => matter.id === id)?.title ?? 'Linked matter' : 'General client activity';
  const activeMembers = data.members.filter(member => member.status === 'active');
  const assigneeName = (id: string | null) => id ? activeMembers.find(member => member.user_id === id)?.full_name || activeMembers.find(member => member.user_id === id)?.email || 'Firm member' : 'Unassigned';
  const sortedFollowUps = [...followUps].sort((a, b) => {
    if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
    const aOverdue = isTaskOverdue(a);
    const bOverdue = isTaskOverdue(b);
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
    const aDue = a.due_at ? new Date(a.due_at).getTime() : Number.POSITIVE_INFINITY;
    const bDue = b.due_at ? new Date(b.due_at).getTime() : Number.POSITIVE_INFINITY;
    return aDue - bDue;
  });
  const followUpDueLabel = (item: FollowUp) => {
    if (!item.due_at) return 'No due date';
    const due = new Date(item.due_at);
    if (!Number.isFinite(due.getTime())) return 'Invalid due date';
    return `${isTaskOverdue(item) ? 'Overdue · ' : ''}${due.toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })}`;
  };

  return (
    <div className="client-profile">
      <div className="profile-back"><Button size="sm" variant="ghost" onClick={onBack}><ArrowLeft size={15}/> {backLabel}</Button></div>
      <PageHeading eyebrow="CLIENT PROFILE" title={client.name} subtitle={client.client_type === 'business' ? 'Business client' : 'Individual client'}>
        <Button size="sm" variant="outline" onClick={() => onEdit(client)}><Pencil size={14}/> Edit details</Button>
        <Button size="sm" onClick={() => setActivityOpen(true)}><Plus size={14}/> Record activity</Button>
      </PageHeading>

      <div className="profile-overview">
        <section className="profile-card">
          <div className="profile-card-heading"><h2>Contact details</h2><Status value={client.status === 'active' ? 'Active' : 'Inactive'}/></div>
          <dl className="profile-contact"><div><dt>Email</dt><dd>{client.email ? <a className="text-primary hover:underline" href={`mailto:${client.email}`}>{client.email}</a> : 'Not recorded'}</dd></div><div><dt>Phone</dt><dd>{client.phone ? <a className="text-primary hover:underline" href={`tel:${client.phone.replace(/[^+\d]/g, '')}`}>{client.phone}</a> : 'Not recorded'}</dd></div><div><dt>Client since</dt><dd>{dateOnly(client.created_at)}</dd></div></dl>
        </section>
        {followUpPages.error && <p className="notice-band" role="alert">Follow-ups unavailable: {followUpPages.error.message}</p>}
        <section className="profile-card profile-counts"><div><span>Matters</span><strong>{data.matterCount}</strong></div><div><span>Activities</span><strong>{overallActivityTotal}</strong></div><div><span>Open follow-ups</span><strong>{followUpCounts?.open ?? '—'}</strong></div><div><span>Overdue</span><strong>{followUpCounts?.overdue ?? '—'}</strong></div><ClientFees clientId={clientId}/></section>
      </div>

      <div className="client-profile-tabs" role="group" aria-label="Client profile sections">
        {([{ id: 'overview', label: 'Overview' }, { id: 'contacts', label: 'Contacts' }, { id: 'matters', label: 'Matters & work' }, { id: 'documents', label: 'Documents' }, { id: 'activity', label: 'Activity' }, { id: 'followups', label: 'Follow-ups' }] as const).map(tab => <Button key={tab.id} size="sm" variant={activeTab === tab.id ? 'default' : 'ghost'} aria-pressed={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>{tab.label}{tab.id === 'matters' ? ` (${data.matterCount})` : tab.id === 'documents' ? '' : tab.id === 'activity' ? ` (${overallActivityTotal})` : tab.id === 'followups' ? ` (${followUpCounts?.open ?? '—'})` : ''}</Button>)}
      </div>

      {activeTab === 'contacts' && <ClientContacts firmId={firmId} clientId={clientId}/>}
      {activeTab === 'matters' && <ClientMatterWorkspace clientId={clientId}/>}

      {activeTab === 'documents' && <section className="profile-section client-documents-section">
        <div className="section-heading"><div><h2>Client documents</h2><p>{documentSearchPending || documentQuery.isPending ? 'Loading linked documents…' : `${documentTotal} matching ${documentTotal === 1 ? 'record' : 'records'}`}</p></div></div>
        <div className="filter-bar"><div className="directory-search"><Search size={14}/><input className="field" aria-label="Search client documents" maxLength={100} placeholder="Search documents, categories or matter references…" value={documentSearch} onChange={event => setDocumentSearch(event.target.value)}/></div>{documentSearch && <Button size="sm" variant="ghost" onClick={() => setDocumentSearch('')}>Clear search</Button>}</div>
        {documentSearchPending || documentQuery.isPending ? <p role="status" className="muted-copy">Loading documents…</p> : documentQuery.isError ? <div className="notice-band" role="alert">{documentQuery.error.message}<Button size="sm" variant="outline" onClick={() => documentQuery.refetch()}>Retry</Button></div> : documents.length ? <div className="client-document-list">{documents.map(document => {
          const matter = matters.find(item => item.id === document.matter_id);
          return <article className="client-document-item" key={document.id}>
            <div className="client-document-icon"><FileText size={17}/></div>
            <div className="client-document-main"><button type="button" className="text-link text-left font-semibold" onClick={() => openRecord({ id: document.id, title: document.name, kind: 'Document', destination: 'documents' })}>{document.name}</button><span>{matter ? (matter.reference ? matter.reference + ' · ' : '') + matter.title : document.matter_id ? 'Linked matter' : 'Filed directly to client'}</span></div>
            <span className="client-document-category">{document.category || 'Uncategorised'}</span>
            <span className="status status-neutral">{document.status.replaceAll('_', ' ')}</span>
            <time>{new Date(document.created_at).toLocaleDateString('en-AU')}</time>
          </article>;
        })}</div> : <div className="empty-state compact"><FileText size={22}/><h2>{documentSearch ? 'No matching documents' : 'No client documents yet'}</h2><p>{documentSearch ? 'Try a different search.' : 'Documents filed directly to this client or to their accessible matters appear here.'}</p></div>}
        {!documentQuery.isPending && !documentQuery.isError && !documentSearchPending && documentTotal > 0 && <div className="live-records-pagination" aria-live="polite"><span>{documents.length} of {documentTotal} documents loaded</span>{documentQuery.hasNextPage && <Button size="sm" variant="outline" disabled={documentQuery.isFetchingNextPage} onClick={() => documentQuery.fetchNextPage()}>{documentQuery.isFetchingNextPage ? 'Loading…' : 'Load more documents'}</Button>}</div>}
        <p className="muted-copy">Select a document to open it in Document Centre using the firm's existing file access controls.</p>
      </section>}

      <div className="profile-columns client-profile-single-column">
        {activeTab === 'activity' && <section className="profile-section">
          <div className="section-heading"><div><h2>Activity & notes</h2><p>{activitySearchPending || activityPagesQuery.isPending ? 'Loading activities…' : `${activityTotal} matching records · ${overallActivityTotal} total activities`}</p></div><div className="heading-actions"><Button size="sm" variant="outline" onClick={exportActivities} disabled={activitySearchPending || activityPagesQuery.isPending || activityPagesQuery.isError || !visibleActivities.length}><Download size={14}/> Export loaded</Button><Button size="sm" variant="outline" onClick={() => { setActivityType('internal_note'); setActivityOpen(true); }}><Plus size={14}/> Add note</Button></div></div>
          {(overallActivityTotal > 0 || activitySearch || activityFilter !== 'all') && <div className="filter-bar"><div className="directory-search"><Search size={14}/><input className="field" aria-label="Search client activity" maxLength={200} placeholder="Search activity, subject or details…" value={activitySearch} onChange={event => setActivitySearch(event.target.value)}/></div><select className="select-field" aria-label="Filter activity type" value={activityFilter} onChange={event => setActivityFilter(event.target.value as ClientActivityFilter)}><option value="all">All activity types</option><option value="internal_note">Internal notes</option><option value="email">Emails</option><option value="phone">Phone calls</option><option value="meeting">Meetings</option><option value="other">Other</option></select></div>}
          {activitySearchPending || activityPagesQuery.isPending ? <p role="status" className="muted-copy">Loading client activity…</p> : activityPagesQuery.error ? <div className="notice-band" role="alert">{activityPagesQuery.error.message}<Button size="sm" variant="outline" onClick={() => activityPagesQuery.refetch()}>Retry</Button></div> : visibleActivities.length ? <div className="activity-timeline">{visibleActivities.map((item) => <article className="activity-item" key={item.id}>
            <div className="activity-icon">{item.channel === 'internal_note' ? <FileText size={15}/> : item.channel === 'email' ? <Mail size={15}/> : item.channel === 'phone' ? <Phone size={15}/> : <MessageSquare size={15}/>}</div>
            <div className="activity-content"><div className="activity-meta"><strong>{item.subject || (item.channel === 'internal_note' ? 'Internal note' : item.channel.replaceAll('_',' '))}</strong><time>{dateTime(item.occurred_at)}</time></div><p>{item.body}</p><span>{item.channel === 'internal_note' ? 'Firm-internal note (visible to authorised firm members)' : item.direction === 'inbound' ? 'Incoming' : 'Outgoing'} · {matterName(item.matter_id)}</span></div>
          </article>)}</div> : activitySearch || activityFilter !== 'all' ? <div className="empty-state compact"><Search size={20}/><p>No activities match the current search or type filter.</p><Button size="sm" variant="outline" onClick={() => { setActivitySearch(''); setActivityFilter('all'); }}>Clear filters</Button></div> : <div className="empty-state compact"><FileText size={22}/><h2>No activity recorded</h2> <Button size="sm" onClick={() => setActivityOpen(true)}><Plus size={14}/> Add first activity</Button></div>}
          {!activitySearchPending && !activityPagesQuery.isPending && !activityPagesQuery.isError && activityTotal > 0 && <div className="live-records-pagination" aria-live="polite"><span>{activityRecords.length} of {activityTotal} activities loaded</span>{activityPagesQuery.hasNextPage && <Button size="sm" variant="outline" disabled={activityPagesQuery.isFetchingNextPage} onClick={() => activityPagesQuery.fetchNextPage()}>{activityPagesQuery.isFetchingNextPage ? 'Loading…' : 'Load older activity'}</Button>}</div>}
        </section>}

        {(activeTab === 'overview' || activeTab === 'followups') && <div className="profile-side">
          {activeTab === 'overview' && <>
            <section className="profile-section">
              <div className="section-heading"><div><h2>Matters</h2></div><Button size="sm" variant="ghost" onClick={() => setActiveTab('matters')}>View all</Button></div>
              {matters.length ? <div className="profile-list">{matters.slice(0, 5).map((matter) => <div className="profile-list-item" key={matter.id}><div><button type="button" className="text-link text-left font-semibold" onClick={() => openRecord({ id: matter.id, title: matter.title, destination: 'matters', kind: 'Matter' })}>{matter.title}</button><span>{matter.reference || 'No reference'} · {matter.practice_area || 'Practice area not set'}</span></div><Status value={matter.status.replaceAll('_',' ')}/></div>)}</div> : <div className="empty-state compact"><Users size={20}/><p>No matters linked to this client yet.</p></div>}
              {data.matterCount > 5 && <p className="sample-note">{data.matterCount - 5} additional matters</p>}
            </section>
            <section className="profile-section">
              <div className="section-heading"><div><h2>Original enquiries</h2>{!intakeQuery.isPending && !intakeQuery.isError && <p>{intakeTotal} linked {intakeTotal === 1 ? 'enquiry' : 'enquiries'}</p>}</div></div>
              {intakeQuery.isPending ? <p role="status" className="muted-copy">Loading intake history…</p> : intakeQuery.isError ? <div className="notice-band" role="alert">{intakeQuery.error.message}<Button size="sm" variant="outline" onClick={() => intakeQuery.refetch()}>Retry</Button></div> : intakeRecords.length ? <div className="profile-list">{intakeRecords.map(enquiry => <div className="profile-list-item" key={enquiry.id}>
                <div><button type="button" className="text-link text-left font-semibold" onClick={() => openRecord({ id: enquiry.id, title: enquiry.name, destination: 'clients', kind: 'Enquiry' })}>{enquiry.name}</button><span>{enquiry.practice_area || 'Practice area not set'} · {enquiry.lead_source.replaceAll('_', ' ')} · {dateOnly(enquiry.created_at)}</span><span>Conflict record: {enquiry.conflict_check_status.replaceAll('_',' ')} · {assigneeName(enquiry.assigned_to)}</span></div><Status value={enquiry.status.replaceAll('_', ' ')}/>
              </div>)}</div> : <div className="empty-state compact"><MessageSquare size={20}/><p>No enquiry was linked to this client.</p></div>}
              {intakeQuery.hasNextPage && <div className="live-records-pagination"><span>{intakeRecords.length} of {intakeTotal} loaded</span><Button size="sm" variant="outline" disabled={intakeQuery.isFetchingNextPage} onClick={() => intakeQuery.fetchNextPage()}>Load more enquiries</Button></div>}
            </section>
            <section className="profile-section">
              <div className="section-heading"><div><h2>Recent activity</h2></div><Button size="sm" variant="ghost" onClick={() => setActiveTab('activity')}>View all</Button></div>
              {activities.length ? <div className="profile-list">{[...activities].sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()).slice(0, 5).map(item => <div className="profile-list-item" key={item.id}><div><strong>{item.subject || (item.channel === 'internal_note' ? 'Internal note' : item.channel.replaceAll('_', ' '))}</strong><span>{item.body || 'No details recorded'}</span><span>{item.channel === 'internal_note' ? 'Internal note' : item.direction === 'inbound' ? 'Incoming' : 'Outgoing'} · {matterName(item.matter_id)}</span></div><time className="muted-copy">{dateOnly(item.occurred_at)}</time></div>)}</div> : <div className="empty-state compact"><MessageSquare size={20}/><p>No activity recorded.</p></div>}
            </section>
          </>}
          <section className="profile-section">
            <div className="section-heading"><div><h2>Follow-ups</h2></div><Button size="sm" variant="outline" onClick={() => { setFollowUpMatter(''); setFollowUpAssignee(userId ?? ''); setFollowUpOpen(true); }}><Plus size={14}/> Schedule follow-up</Button></div>
            {followUpPages.isPending ? <p role="status">Loading follow-ups…</p> : followUpPages.error ? <Button variant="outline" size="sm" onClick={() => followUpPages.refetch()}>Retry follow-ups</Button> : followUps.length ? <div className="profile-list">{sortedFollowUps.map((item) => <div className={`follow-up-item ${item.completed ? 'is-complete' : ''}`} key={item.id}><button type="button" aria-label={item.completed ? 'Reopen follow-up' : 'Complete follow-up'} onClick={() => completionMutation.mutate(item)} disabled={completionMutation.isPending}><CheckCircle2 size={17}/></button><div><strong>{item.title}</strong><span>{followUpDueLabel(item)} · {item.matter_title || (item.matter_id ? matterName(item.matter_id) : 'General client follow-up')} · {assigneeName(item.assignee_id)}</span></div></div>)}</div> : <div className="empty-state compact"><CalendarClock size={20}/><p>No follow-ups yet.</p></div>}
            {followUpPages.hasNextPage && <Button type="button" variant="outline" size="sm" disabled={followUpPages.isFetchingNextPage} onClick={() => followUpPages.fetchNextPage()}>Load more follow-ups</Button>}
          </section>
        </div>}
      </div>

      {activityOpen && <Modal title="Record client activity" onClose={() => setActivityOpen(false)} wide><form className="form-stack" onSubmit={submitActivity}>
        <label>Activity type<select className="select-field" value={activityType} onChange={(event) => setActivityType(event.target.value)}><option value="internal_note">Internal note (visible to authorised firm members)</option><option value="email">Email</option><option value="phone">Phone call</option><option value="meeting">Meeting</option><option value="other">Other</option></select></label>
        {activityType !== 'internal_note' && <label>Direction<select className="select-field" value={activityDirection} onChange={(event) => setActivityDirection(event.target.value)}><option value="outbound">Outgoing</option><option value="inbound">Incoming</option></select></label>}
        <p className="muted-copy">Record an activity that actually occurred. This does not send an email or place a call.</p>
        <label>Occurred at (optional, {activityZone})<input className="field" type="datetime-local" value={activityOccurredAt} onChange={event => setActivityOccurredAt(event.target.value)}/><span className="muted-copy">Leave blank to record the current time.</span></label>
        <RelatedMatter firmId={firmId} clientId={clientId} value={activityMatter} change={setActivityMatter} matters={matters}/>
        <label>Subject (optional)<input className="field" maxLength={200} value={activitySubject} onChange={(event) => setActivitySubject(event.target.value)}/></label>
        <label>Details<textarea className="field" rows={5} required maxLength={10000} value={activityBody} onChange={(event) => setActivityBody(event.target.value)} placeholder="Record what happened, what was discussed and any agreed next steps…"/></label>
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setActivityOpen(false)}>Cancel</Button><Button type="submit" disabled={activityMutation.isPending}>{activityMutation.isPending ? 'Saving…' : 'Save activity'}</Button></div>
      </form></Modal>}

      {followUpOpen && <Modal title="Schedule follow-up" onClose={() => setFollowUpOpen(false)}><form className="form-stack" onSubmit={submitFollowUp}>
        <RelatedMatter firmId={firmId} clientId={clientId} value={followUpMatter} change={setFollowUpMatter} matters={matters}/>
        {!followUpMatter && <p className="muted-copy">This is a general client task visible to authorised firm members. Choose a matter for confidential matter-specific work.</p>}
        <label>Follow-up task<input required className="field" maxLength={200} value={followUpTitle} onChange={(event) => setFollowUpTitle(event.target.value)} placeholder="e.g. Call client with update"/></label>
        <label>Assigned to<select className="select-field" value={followUpAssignee || userId || ''} onChange={event => setFollowUpAssignee(event.target.value)}>{activeMembers.map(member => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Firm member'}</option>)}</select></label>
        <label>Due date and time ({draftZone})<input required type="datetime-local" className="field" value={followUpDue} onChange={(event) => setFollowUpDue(event.target.value)}/></label>
        <div className="heading-actions"><Button type="button" variant="outline" onClick={() => setFollowUpOpen(false)}>Cancel</Button><Button type="submit" disabled={followUpMutation.isPending}>{followUpMutation.isPending ? 'Saving…' : 'Schedule follow-up'}</Button></div>
      </form></Modal>}
    </div>
  );
}
