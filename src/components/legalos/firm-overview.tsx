import { useScheduleZone } from './schedule-zone';
import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, CalendarClock, CircleAlert, Clock3, FileText, FolderKanban, ListTodo, Printer, Scale, UserRoundPlus, ClipboardCheck } from 'lucide-react';
import { getFirmDashboard } from '@/lib/legalos/firm.functions';
import { getFirmAwareness } from '@/lib/legalos/requirements.functions';
import { getFirmEvents, getMattersWithoutFutureDate, getOverdueFirmEvents } from '@/lib/legalos/events.functions';
import { getUrgentEnquiries } from '@/lib/legalos/intake.functions';
import { EVENT_KIND_LABELS, eventUrgency, formatEventWhen, upcomingEvents, type EventKind } from '@/lib/legalos/event-utils';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { PageHeading, Status } from './primitives';
import { LiveRecords } from './live-records';
import { useGlobalSearchRequest } from './global-search-context';
import { getDailyGreeting } from '@/lib/legalos/dashboard-utils';
import { formatBillingAmount } from '@/lib/legalos/billing-decimal';

function dueLabel(value: string | null, zone: string) {
  if (!value) return 'No due date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No due date' : date.toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
}
type FirmAwarenessItem = {
  id: string;
  matterId: string;
  matterTitle: string;
  matterReference: string | null;
  title: string;
  state: 'overdue' | 'follow_up' | 'review_due' | 'timing_needs_review' | 'upcoming';
  attentionRequired: boolean;
  nextRelevantAt: string | null;
  nextRelevantLabel: string | null;
  expectedAt: string | null;
  dueAt: string | null;
  followUpAt: string | null;
  reviewAt: string | null;
  timeZone: string;
  waitingOn: string | null;
  sourceLabels: string[];
};

function countLabel(value: number | undefined, singular: string, plural = singular + 's') {
  const count = value ?? 0;
  return count + ' ' + (count === 1 ? singular : plural);
}

export function FirmOverview() {
  const zone = useScheduleZone();
  const { firm, role } = useFirm();
  const { openRecord } = useGlobalSearchRequest();
  const loadDashboard = useServerFn(getFirmDashboard);
  const firmId = firm?.id ?? '';
  const dashboard = useQuery({ queryKey: ['firm', firmId, 'dashboard', zone], queryFn: () => loadDashboard({ data: { firmId, zone } }), enabled: !!firmId, refetchInterval: 60_000 });
  const loadAwareness = useServerFn(getFirmAwareness);
  const awareness = useQuery({ queryKey: ['firm', firmId, 'awareness', zone], queryFn: () => loadAwareness({ data: { firmId, zone } }), enabled: !!firmId, refetchInterval: 60_000 });
  const loadEvents = useServerFn(getFirmEvents);
  const loadNoDate = useServerFn(getMattersWithoutFutureDate);
  const loadOverdueEvents = useServerFn(getOverdueFirmEvents);
  const events = useQuery({ queryKey: ['firm', firmId, 'events', 'today'], queryFn: () => loadEvents({ data: { firmId, from: new Date().toISOString(), to: new Date(Date.now() + 21 * 24 * 3600 * 1000).toISOString(), status: 'scheduled', offset: 0, limit: 100 } }), enabled: !!firmId, refetchInterval: 5 * 60 * 1000 });
  const overdueQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'unresolved-past-court-dates'], initialPageParam: 0,
    queryFn: ({ pageParam }) => loadOverdueEvents({ data: { firmId, offset: pageParam, limit: 100 } }),
    getNextPageParam: lastPage => lastPage.offset + lastPage.events.length < lastPage.total ? lastPage.offset + lastPage.events.length : undefined,
    enabled: !!firmId, refetchInterval: 5 * 60 * 1000,
  });
  const loadUrgent = useServerFn(getUrgentEnquiries);
  const urgent = useQuery({ queryKey: ['firm', firmId, 'urgent-enquiries'], queryFn: () => loadUrgent({ data: { firmId } }), enabled: !!firmId, refetchInterval: 2 * 60 * 1000 });
  const noDate = useQuery({ queryKey: ['firm', firmId, 'matters-without-date'], queryFn: () => loadNoDate({ data: { firmId } }), enabled: !!firmId, refetchInterval: 5 * 60 * 1000 });

  if (!firm) return <FirmOnboarding />;
  const now = new Date();
  const greeting = getDailyGreeting(now, zone);
  const soon = upcomingEvents(events.data?.events ?? [], now).slice(0, 8);
  const missed = overdueQuery.data?.pages.flatMap(page => page.events) ?? [];
  const overdueTotal = overdueQuery.data?.pages[0]?.total ?? 0;
  const counts = dashboard.data?.counts;
  const tasks = dashboard.data?.tasks ?? [];
  const enquiries = dashboard.data?.enquiries ?? [];
  const mattersWithoutAction = dashboard.data?.mattersWithoutNextAction ?? [];
  const money = (cents: number, currency: string) => formatBillingAmount(cents, currency);
  const billingSummary = dashboard.data?.billingSummary;
  const awarenessItems = (awareness.data?.items ?? []) as FirmAwarenessItem[];
  const metrics = [
    { label: 'Overdue tasks', value: counts?.overdueTasks ?? '—', note: countLabel(counts?.openTasks, 'open task'), icon: CircleAlert, to: '/tasks' as const, warning: !!counts?.overdueTasks },
    { label: 'Requirement alerts', value: awareness.isPending || awareness.isError ? '—' : awareness.data?.attentionCount ?? 0, note: 'Due, follow-up or review', icon: ClipboardCheck, to: '/matters' as const, warning: awareness.isError || !!awareness.data?.attentionCount },
    { label: 'Upcoming dates · 21 days', value: events.isPending || events.isError ? '—' : events.data?.total ?? 0, note: 'Hearings and deadlines', icon: CalendarClock, to: '/calendar' as const, warning: events.isError || soon.some(event => eventUrgency(event.starts_at, now) === 'urgent') },
    { label: 'Urgent enquiries', value: urgent.isPending || urgent.isError ? '—' : urgent.data?.total ?? 0, note: 'Require prompt attention', icon: UserRoundPlus, to: '/clients' as const, warning: urgent.isError || !!urgent.data?.total },
    { label: 'Matters without a next task', value: counts?.mattersWithoutNextAction ?? '—', note: 'No open task is linked', icon: FolderKanban, to: '/matters' as const, warning: !!counts?.mattersWithoutNextAction },
    { label: 'New enquiries', value: counts?.newEnquiries ?? '—', note: countLabel(counts?.staleEnquiries, 'enquiry waiting 48+ hours', 'enquiries waiting 48+ hours'), icon: FileText, to: '/clients' as const, warning: !!counts?.staleEnquiries },
  ];

  return <>
    <PageHeading eyebrow="PRACTICE OVERVIEW" title="Today" subtitle={firm.name + ' · ' + now.toLocaleDateString('en-AU', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
      <Button size="sm" variant="outline" asChild><Link to="/court-list"><Printer size={14}/> Court list</Link></Button>
    </PageHeading>
    {dashboard.isPending ? <div className="today-loading" role="status">Preparing your firm's day…</div> : dashboard.error ? <div className="notice-band" role="alert">{dashboard.error.message}</div> : <>
      <section className="today-briefing" aria-label="Daily priorities">
        <div className="today-briefing-intro">
          <div className="today-briefing-kicker"><span className="today-briefing-indicator"/> DAILY BRIEFING</div>
          <h2>{greeting}.</h2>
          <p>A clear view of what needs attention across your practice today.</p>
          <div className="today-briefing-foot"><span>{firm.name}</span><span className="today-briefing-divider"/> <span>{now.toLocaleDateString('en-AU', { timeZone: zone, day: 'numeric', month: 'long' })}</span></div>
        </div>
        <div className="today-briefing-focus">
          <div className="today-briefing-focus-heading"><span>PRIORITY CHECK</span><span>01 — 04</span></div>
          <div className="today-priority-links">
            <Link to="/tasks" className={(counts?.overdueTasks ?? 0) > 0 ? 'today-priority-card is-warning' : 'today-priority-card'}>
              <span className="today-priority-index">01</span><span className="today-priority-copy"><strong>Tasks requiring action</strong><small>{counts?.overdueTasks || counts?.dueToday ? [counts.overdueTasks ? countLabel(counts.overdueTasks, 'overdue task') : null, counts.dueToday ? countLabel(counts.dueToday, 'task due today', 'tasks due today') : null].filter(Boolean).join(' · ') : 'No overdue or due-today tasks'}</small></span><ArrowRight size={16}/>
            </Link>
            <Link to="/clients" className={urgent.isError || urgent.data?.total ? 'today-priority-card is-warning' : 'today-priority-card'}>
              <span className="today-priority-index">02</span><span className="today-priority-copy"><strong>Urgent client enquiries</strong><small>{urgent.isPending ? 'Checking enquiries…' : urgent.isError ? 'Could not check enquiries — verify in CRM' : urgent.data?.total ? countLabel(urgent.data.total, 'enquiry needs', 'enquiries need') + ' a response' : 'No urgent enquiries waiting'}</small></span><ArrowRight size={16}/>
            </Link>
            <Link to="/court-list" className={overdueQuery.isError || overdueTotal ? 'today-priority-card is-warning' : 'today-priority-card'}>
              <span className="today-priority-index">03</span><span className="today-priority-copy"><strong>Past court dates</strong><small>{overdueQuery.isPending ? 'Checking court outcomes…' : overdueQuery.isError ? 'Could not check past dates — verify in court list' : overdueTotal ? countLabel(overdueTotal, 'date needs', 'dates need') + ' an outcome' : 'No unresolved past dates'}</small></span><ArrowRight size={16}/>
            </Link>
            <Link to="/matters" className={awareness.isError || (awareness.data?.attentionCount ?? 0) > 0 ? 'today-priority-card is-warning' : 'today-priority-card'}>
              <span className="today-priority-index">04</span><span className="today-priority-copy"><strong>Tracked matter requirements</strong><small>{awareness.isPending ? 'Checking matter requirements…' : awareness.isError ? 'Could not check requirements — verify in matters' : awareness.data?.attentionCount ? countLabel(awareness.data.attentionCount, 'requirement needs', 'requirements need') + ' attention' : awareness.data?.upcomingCount ? countLabel(awareness.data.upcomingCount, 'requirement coming due', 'requirements coming due') : 'No due follow-ups or reviews'}</small></span><ArrowRight size={16}/>
            </Link>
          </div>
        </div>
      </section>

      <section className="today-metrics" aria-label="Practice overview">
        {metrics.map(({ label, value, note, icon: Icon, to, warning }) => <Link className={'today-metric-card' + (warning ? ' is-warning' : '')} to={to} key={label}>
          <span className="today-metric-label">{label}<Icon size={17}/></span><strong>{value}</strong><small>{note}</small>
        </Link>)}
      </section>
      <section className="today-panel" aria-label="Matter requirements needing attention">
        <div className="today-panel-heading"><div><span className="eyebrow">Matter awareness</span><h2>Requirements needing attention</h2><p>Explicit deadlines, follow-ups and review points across accessible matters.</p></div><Link to="/matters" className="today-panel-link">Open matters <ArrowRight size={14}/></Link></div>
        {awareness.isPending ? <p className="today-empty" role="status">Checking tracked matter requirements…</p> : awareness.error ? <p className="today-inline-error" role="alert">{awareness.error.message}</p> : awarenessItems.length ? <div className="today-task-list">
          {awarenessItems.map(item => {
            const status = item.state === 'overdue' ? 'Overdue' : item.state === 'follow_up' ? 'Follow-up due' : item.state === 'review_due' ? 'Review due' : item.state === 'timing_needs_review' ? 'Timing needs review' : 'Upcoming';
            const when = item.nextRelevantAt ? dueLabel(item.nextRelevantAt, item.timeZone || zone) : 'Check recorded timing';
            return <article className="today-task-item" key={item.id}>
              <span className={'today-task-marker' + (item.attentionRequired ? ' is-overdue' : '')}><ClipboardCheck size={16}/></span>
              <div className="today-task-detail">
                <strong>{item.title}</strong>
                <span>{[item.matterReference, item.matterTitle, item.waitingOn ? 'Waiting on ' + item.waitingOn : null].filter(Boolean).join(' · ')}</span>
                <small className={item.attentionRequired ? 'is-overdue' : ''}>{status} · {when}{item.sourceLabels?.length ? ' · Source: ' + item.sourceLabels[0] : ''}</small>
              </div>
              <Status value={status}/>
              <Link to="/matters" className="today-item-open" aria-label={`Open matter: ${item.matterTitle}`} onClick={() => openRecord({ id: item.matterId, kind: 'Matter', title: item.matterTitle, destination: 'matters' })}>Open</Link>
            </article>;
          })}
        </div> : <div className="today-empty-state"><ClipboardCheck size={22}/><strong>No tracked requirements need attention</strong><span>Unassessed or inactive requirements stay quiet. Expected response dates alone do not become overdue.</span></div>}
        {awareness.data?.truncated && <p className="muted-copy text-xs mt-2">Showing the first 20 surfaced requirements from the current evaluation window.</p>}
      </section>

      {(urgent.isError || events.isError || overdueQuery.isError || noDate.isError || awareness.isError) && <div className="today-data-warning" role="alert"><CircleAlert size={16}/><span>Some live information could not be refreshed. Check the relevant workspace before relying on this overview.</span></div>}

      <div className="today-content-grid">
        <div className="today-main-column">
          <section className="today-panel">
            <div className="today-panel-heading"><div><span className="eyebrow">Your schedule</span><h2>Upcoming court dates & deadlines</h2><p>Next 21 days, in chronological order.</p></div><Link to="/calendar" className="today-panel-link">Open calendar <ArrowRight size={14}/></Link></div>
            {events.isPending ? <p className="today-empty" role="status">Loading the firm's schedule…</p> : events.error ? <p className="today-inline-error" role="alert">{events.error.message}</p> : soon.length ? <div className="today-agenda">
              {soon.map(event => {
                const urgentEvent = eventUrgency(event.starts_at, now) === 'urgent';
                return <article className="today-agenda-item" key={event.id}>
                  <div className={'today-agenda-date' + (urgentEvent ? ' is-urgent' : '')}><strong>{new Date(event.starts_at).toLocaleDateString('en-AU', { timeZone: zone, day: '2-digit' })}</strong><span>{new Date(event.starts_at).toLocaleDateString('en-AU', { timeZone: zone, month: 'short' })}</span></div>
                  <div className="today-agenda-detail"><strong>{event.title}</strong><span>{[event.client_name, event.matter_reference, event.matter_title, event.court].filter(Boolean).join(' · ') || EVENT_KIND_LABELS[event.kind as EventKind] || event.kind}</span><small>{formatEventWhen(event.starts_at, now, zone)} · {EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind}</small></div>
                  <Link to="/matters" className="today-record-open" onClick={() => openRecord({ id: event.matter_id, kind: 'Matter', title: event.matter_title ?? event.title, destination: 'matters', tab: 'dates' })}>Open <ArrowRight size={13}/></Link>
                </article>;
              })}
            </div> : <div className="today-empty-state"><CalendarClock size={22}/><strong>No upcoming dates recorded</strong><span>New court dates and deadlines linked to matters will appear here.</span></div>}
          </section>

          <section className="today-panel">
            <div className="today-panel-heading"><div><span className="eyebrow">Work queue</span><h2>Tasks to move forward</h2><p>Open tasks, with the nearest due dates first.</p></div><Link to="/tasks" className="today-panel-link">Open tasks <ArrowRight size={14}/></Link></div>
            {tasks.length ? <div className="today-task-list">{tasks.map(task => {
              const overdue = !!task.due_at && new Date(task.due_at).getTime() < Date.now();
              return <article className="today-task-item" key={task.id}><span className={'today-task-marker' + (overdue ? ' is-overdue' : '')}><ListTodo size={16}/></span><div className="today-task-detail"><strong>{task.title}</strong><span>{[task.matter_reference, task.matter_title || 'General firm task', task.assignee_name || (task.assignee_id ? 'Assigned member' : 'Unassigned')].filter(Boolean).join(' · ')}</span><small className={overdue ? 'is-overdue' : ''}>{dueLabel(task.due_at, zone)}{overdue ? ' · Overdue' : ''}</small></div><Status value={overdue ? 'Overdue' : 'Open'}/><Link to="/tasks" className="today-item-open" aria-label={`Open task: ${task.title}`} onClick={() => openRecord({ id: task.id, kind: 'Task', title: task.title, destination: 'tasks' })}>Open</Link></article>;
            })}</div> : <div className="today-empty-state"><ListTodo size={22}/><strong>No open tasks recorded</strong><span>Tasks assigned to the firm will appear here.</span></div>}
          </section>

          <section className="today-panel">
            <div className="today-panel-heading"><div><span className="eyebrow">Client intake</span><h2>Enquiries to follow up</h2><p>Recent enquiries that have not been converted or declined.</p></div><Link to="/clients" className="today-panel-link">Open CRM <ArrowRight size={14}/></Link></div>
            {enquiries.length ? <div className="today-enquiry-list">{enquiries.map(enquiry => <Link to="/clients" className="today-enquiry-item" key={enquiry.id} aria-label={`Open enquiry from ${enquiry.name}`} onClick={() => openRecord({ id: enquiry.id, kind: 'Enquiry', title: enquiry.name, destination: 'clients' })}><span className="today-enquiry-avatar">{enquiry.name.trim().split(' ').slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || 'E'}</span><div className="today-enquiry-detail"><strong>{enquiry.name}</strong><span>{enquiry.practice_area || 'Practice area not specified'} · Received {new Date(enquiry.created_at).toLocaleDateString('en-AU', { timeZone: zone, day: 'numeric', month: 'short' })}</span><small>{[enquiry.email, enquiry.phone].filter(Boolean).join(' · ') || 'No contact details recorded'}</small></div><Status value={enquiry.status.replaceAll('_', ' ')}/><ArrowRight size={15}/></Link>)}</div> : <div className="today-empty-state"><UserRoundPlus size={22}/><strong>No enquiries awaiting follow-up</strong><span>New client enquiries will be surfaced here.</span></div>}
          </section>
        </div>

        <aside className="today-side-column" aria-label="Matter attention">
          <section className="today-side-panel">
            <div className="today-side-heading"><div><span className="eyebrow">Matter health</span><h2>Needs a next step</h2></div><span className="today-side-count">{counts?.mattersWithoutNextAction ?? '—'}</span></div>
            <p className="today-side-description">Open matters with no outstanding task linked.</p>
            {mattersWithoutAction.length ? <div className="today-side-list">{mattersWithoutAction.map(matter => <Link to="/matters" className="today-side-record" key={matter.id} onClick={() => openRecord({ id: matter.id, kind: 'Matter', title: matter.title, destination: 'matters' })}><strong>{matter.title}</strong><span>{[matter.reference, matter.client_name || 'No client linked'].filter(Boolean).join(' · ')}</span><small>{matter.status.replaceAll('_', ' ')}</small></Link>)}{counts && counts.mattersWithoutNextAction > mattersWithoutAction.length && <p className="today-side-footnote">Showing {mattersWithoutAction.length} of {counts.mattersWithoutNextAction}. Open matters to review all.</p>}</div> : <p className="today-side-empty">Every open matter has an incomplete task linked.</p>}
            <Link to="/matters" className="today-side-link">Review matters <ArrowRight size={13}/></Link>
          </section>

          <section className="today-side-panel">
            <div className="today-side-heading"><div><span className="eyebrow">Scheduling gaps</span><h2>Matters without a future date</h2></div><span className={'today-side-count' + (noDate.data?.length ? ' is-warning' : '')}>{noDate.isPending ? '—' : noDate.data?.length ?? 0}</span></div>
            <p className="today-side-description">Matters that may need their next court date or deadline recorded.</p>
            {noDate.isPending ? <p className="today-side-empty">Checking matter schedules…</p> : noDate.error ? <p className="today-inline-error" role="alert">{noDate.error.message}</p> : noDate.data?.length ? <div className="today-side-list">{noDate.data.slice(0, 5).map(matter => <Link to="/matters" className="today-side-record" key={matter.id} onClick={() => openRecord({ id: matter.id, kind: 'Matter', title: matter.title, destination: 'matters', tab: 'dates' })}><strong>{matter.title}</strong><span>{matter.reference || 'No reference recorded'}</span><small>Add next date <ArrowRight size={11}/></small></Link>)}{noDate.data.length > 5 && <p className="today-side-footnote">{noDate.data.length - 5} more matters need a date.</p>}</div> : <p className="today-side-empty">All open matters have a future date recorded.</p>}
            <Link to="/calendar" className="today-side-link">Open calendar <ArrowRight size={13}/></Link>
          </section>

          <section className="today-side-panel today-side-panel-quiet">
            <div className="today-side-heading"><div><span className="eyebrow">Firm snapshot</span><h2>At a glance</h2></div><Clock3 size={17}/></div>
            <div className="today-snapshot-row"><span>Clients</span><strong>{counts?.clients ?? '—'}</strong></div>
            <div className="today-snapshot-row"><span>Matters</span><strong>{counts?.matters ?? '—'}</strong></div>
            <div className="today-snapshot-row"><span>Awaiting client</span><strong>{counts?.awaitingClientMatters ?? '—'}</strong></div>
            {counts?.canViewBilling && <div className="today-snapshot-row"><span>Outstanding invoices</span><strong>{counts.outstandingInvoices}</strong></div>}
            {counts?.canViewBilling && <div className={'today-snapshot-row' + (counts.overdueInvoices > 0 ? ' is-warning' : '')}><span>Overdue invoices</span><strong>{counts.overdueInvoices}</strong></div>}
            {counts?.canViewBilling && billingSummary?.currencyAware && billingSummary.currencies.length === 0 && <div className="today-snapshot-row"><span>Outstanding balances</span><strong>None</strong></div>}
            {counts?.canViewBilling && billingSummary?.currencyAware && billingSummary.currencies.map(balance => <div key={balance.currency} className="contents">
              <div className="today-snapshot-row"><span>Outstanding fees · {balance.currency}</span><strong>{money(balance.outstandingCents, balance.currency)}</strong></div>
              <div className={'today-snapshot-row' + (balance.overdueInvoices > 0 ? ' is-warning' : '')}><span>Overdue fees · {balance.currency}</span><strong>{money(balance.overdueCents, balance.currency)}</strong></div>
            </div>)}
            {counts?.canViewBilling && billingSummary && !billingSummary.currencyAware && <>
              <div className="today-snapshot-row"><span>Fee balances</span><strong>Unavailable</strong></div>
              <p className="muted-copy">Update the database to display each currency separately. Combined totals are hidden to avoid mixing currencies.</p>
            </>}
          </section>

          {overdueTotal > 0 && <section className="today-side-panel today-side-panel-alert">
            <div className="today-side-heading"><div><span className="eyebrow">Schedule review</span><h2>Past dates unresolved</h2></div><span className="today-side-count is-warning">{overdueTotal}</span></div>
            <p className="today-side-description">Record an outcome, adjournment or other resolution.</p>
            {missed.slice(0, 3).map(event => <Link to="/matters" className="today-side-record" key={event.id} onClick={() => openRecord({ id: event.matter_id, kind: 'Matter', title: event.matter_title ?? event.title, destination: 'matters', tab: 'dates' })}><strong>{event.matter_reference || event.title}</strong><span>{event.matter_title || event.client_name || 'Matter'} · {formatEventWhen(event.starts_at, now, zone)}</span><small>Outcome not recorded</small></Link>)}
            <Link to="/court-list" className="today-side-link">Review court list <ArrowRight size={13}/></Link>
          </section>}
        </aside>
      </div>
    </>}
    {role === 'owner' && <LiveRecords kind="audit_events" title="Audit events" />}
  </>;
}
