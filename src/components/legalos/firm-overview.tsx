import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, BriefcaseBusiness, CircleAlert, CreditCard, ListTodo, Printer, Users, UserRoundPlus } from 'lucide-react';
import { getFirmDashboard } from '@/lib/legalos/firm.functions';
import { getFirmEvents, getMattersWithoutFutureDate, getOverdueFirmEvents } from '@/lib/legalos/events.functions';
import { getUrgentEnquiries } from '@/lib/legalos/intake.functions';
import { EVENT_KIND_LABELS, eventUrgency, formatEventWhen, upcomingEvents, type EventKind } from '@/lib/legalos/event-utils';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { PageHeading, SectionHeading, Status } from './primitives';
import { LiveRecords } from './live-records';
import { useGlobalSearchRequest } from './global-search-context';

function dueLabel(value: string | null) {
  if (!value) return 'No due date';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'No due date';
  return date.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
}

export function FirmOverview() {
  const { firm, role } = useFirm();
  const { openRecord } = useGlobalSearchRequest();
  const loadDashboard = useServerFn(getFirmDashboard);
  const firmId = firm?.id ?? '';
  const dashboard = useQuery({
    queryKey: ['firm', firmId, 'dashboard'],
    queryFn: () => loadDashboard({ data: { firmId } }),
    enabled: !!firmId,
  });

  const loadEvents = useServerFn(getFirmEvents);
  const loadNoDate = useServerFn(getMattersWithoutFutureDate);
  const loadOverdueEvents = useServerFn(getOverdueFirmEvents);
  const events = useQuery({
    queryKey: ['firm', firmId, 'events', 'today'],
    queryFn: () => loadEvents({ data: { firmId, from: new Date().toISOString(), to: new Date(Date.now() + 21 * 24 * 3600 * 1000).toISOString(), offset: 0, limit: 100 } }),
    enabled: !!firmId,
    refetchInterval: 5 * 60 * 1000,
  });
  const overdueQuery = useInfiniteQuery({
    queryKey: ['firm', firmId, 'unresolved-past-court-dates'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadOverdueEvents({ data: { firmId, offset: pageParam, limit: 100 } }),
    getNextPageParam: lastPage => lastPage.offset + lastPage.events.length < lastPage.total
      ? lastPage.offset + lastPage.events.length
      : undefined,
    enabled: !!firmId,
    refetchInterval: 5 * 60 * 1000,
  });
  const loadUrgent = useServerFn(getUrgentEnquiries);
  const urgent = useQuery({ queryKey: ['firm', firmId, 'urgent-enquiries'], queryFn: () => loadUrgent({ data: { firmId } }), enabled: !!firmId, refetchInterval: 2 * 60 * 1000 });
  const noDate = useQuery({ queryKey: ['firm', firmId, 'matters-without-date'], queryFn: () => loadNoDate({ data: { firmId } }), enabled: !!firmId, refetchInterval: 5 * 60 * 1000 });

  if (!firm) return <FirmOnboarding />;
  const now = new Date();
  const eventRows = events.data?.events ?? [];
  const soon = upcomingEvents(eventRows, now).slice(0, 8);
  const missed = overdueQuery.data?.pages.flatMap(page => page.events) ?? [];
  const overdueTotal = overdueQuery.data?.pages[0]?.total ?? 0;

  const counts = dashboard.data?.counts;
  const money = (cents: number) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(cents / 100);
  const stats = [
    { label: 'Due today', value: counts?.dueToday ?? '—', note: `${counts?.dueNext7Days ?? 0} more in the next 7 days`, icon: ListTodo, to: '/tasks' as const, warning: false },
    { label: 'Overdue tasks', value: counts?.overdueTasks ?? '—', note: `${counts?.openTasks ?? 0} open in total`, icon: CircleAlert, to: '/tasks' as const, warning: !!counts?.overdueTasks },
    { label: 'Open enquiries', value: counts?.enquiries ?? '—', note: counts?.staleEnquiries ? `${counts.staleEnquiries} waiting 48h+` : `${counts?.newEnquiries ?? 0} new`, icon: UserRoundPlus, to: '/clients' as const, warning: !!counts?.staleEnquiries },
    { label: 'Matters with no open task', value: counts?.mattersWithoutNextAction ?? '—', note: `${counts?.matters ?? 0} matters in total`, icon: BriefcaseBusiness, to: '/matters' as const, warning: !!counts?.mattersWithoutNextAction },
    ...(counts?.canViewBilling ? [
      { label: 'Outstanding fees', value: money(counts.outstandingCents), note: `${counts.outstandingInvoices} unpaid invoices`, icon: CreditCard, to: '/payments' as const, warning: false },
      { label: 'Overdue fees', value: money(counts.overdueCents), note: `${counts.overdueInvoices} past due`, icon: CircleAlert, to: '/payments' as const, warning: counts.overdueInvoices > 0 },
    ] : []),
  ];

  return <>
    <PageHeading title="Today" subtitle={`${firm.name} · ${new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}><Button size="sm" variant="outline" asChild><Link to="/court-list"><Printer size={14}/> Court list</Link></Button></PageHeading>
    {dashboard.isPending ? <p role="status">Loading your firm overview…</p> : dashboard.error ? <p role="alert">{dashboard.error.message}</p> : <>
    {!!urgent.data?.length && <section className="matter-section mb-8">
      <SectionHeading title="Urgent enquiries" subtitle="Reply to these first." to="/clients" action="Open CRM" />
      <div className="task-list">
        {urgent.data.map(enquiry => <article className="task-item" key={enquiry.id}>
          <div className="min-w-0 flex-1">
            <h3>{enquiry.name}</h3>
            {enquiry.message && <p>{enquiry.message.length > 140 ? enquiry.message.slice(0, 140) + '…' : enquiry.message}</p>}
            <small className="flex flex-wrap gap-3 mt-2 text-destructive font-medium">{new Date(enquiry.created_at).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}{enquiry.phone && <a className="hover:underline" href={`tel:${enquiry.phone.replace(/[^+\d]/g, '')}`}>{enquiry.phone}</a>}{enquiry.email && <a className="hover:underline" href={`mailto:${enquiry.email}`}>{enquiry.email}</a>}</small>
          </div>
          <Status value={enquiry.urgency === 'urgent' ? 'Urgent' : 'High'} />
        </article>)}
      </div>
    </section>}
    {(overdueQuery.isPending || overdueQuery.error || overdueTotal > 0) && <section className="matter-section mb-8">
      <SectionHeading title="Unresolved past court dates" subtitle="These remain here until an outcome is recorded or the date is otherwise resolved." to="/court-list" action="Court list" />
      {overdueQuery.error && <p role="alert" className="text-destructive">{overdueQuery.error.message}</p>}
      {overdueQuery.isPending && !overdueQuery.data && <p role="status">Checking unresolved past court dates…</p>}
      <div className="task-list">
        {missed.map(event => <article className="task-item" key={event.id}>
          <div className="min-w-0 flex-1"><h3>{event.title} <small className="muted-copy">· {EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind}</small></h3><p>{event.client_name ? `${event.client_name} · ` : ''}{event.matter_reference ? `${event.matter_reference} · ` : ''}{event.matter_title}{event.court ? ` · ${event.court}` : ''}</p><small className="text-destructive font-medium">{formatEventWhen(event.starts_at, now)} · Outcome not recorded</small></div>
          <div className="flex flex-wrap items-center gap-2"><Status value="Overdue" /><Button size="sm" variant="outline" onClick={() => openRecord({ id: event.matter_id, kind: 'Matter', title: event.matter_title ?? event.title, destination: 'matters', tab: 'dates' })}>Open matter <ArrowRight size={13}/></Button></div>
        </article>)}
      </div>
      {overdueTotal > missed.length && <div className="live-records-pagination"><span>Showing {missed.length} of {overdueTotal} unresolved past court dates.</span><Button size="sm" variant="outline" disabled={overdueQuery.isFetchingNextPage} onClick={() => overdueQuery.fetchNextPage()}>{overdueQuery.isFetchingNextPage ? 'Loading…' : 'Load more unresolved dates'}</Button></div>}
    </section>}
    {(soon.length > 0 || events.error) && <section className="matter-section mb-8">
      <SectionHeading title="Upcoming court dates and deadlines" subtitle="Next three weeks. Red means within 48 hours." to="/calendar" action="Calendar" />
      {events.error && <p role="alert" className="text-destructive">{events.error.message}</p>}
      <div className="task-list">
        {soon.map(event => {
          const urgent = eventUrgency(event.starts_at, now) === 'urgent';
          return <article className="task-item" key={event.id}>
            <div className="min-w-0 flex-1">
              <h3>{event.title} <small className="muted-copy">· {EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind}</small></h3>
              <p>{event.client_name ? `${event.client_name} · ` : ''}{event.matter_reference ? `${event.matter_reference} · ` : ''}{event.matter_title}{event.court ? ` · ${event.court}` : ''}</p>
              <small className={urgent ? 'text-destructive font-medium' : 'muted-copy'}>{formatEventWhen(event.starts_at, now)}</small>
            </div>
            <div className="flex flex-wrap items-center gap-2"><Status value={urgent ? 'Within 48h' : 'Scheduled'} /><Button size="sm" variant="outline" onClick={() => openRecord({ id: event.matter_id, kind: 'Matter', title: event.matter_title ?? event.title, destination: 'matters', tab: 'dates' })}>Open matter <ArrowRight size={13}/></Button></div>
          </article>;
        })}
      </div>
    </section>}
    {noDate.error && <div className="notice-band mb-8" role="alert"><CircleAlert />Could not verify which open matters have no future court date. {noDate.error.message}</div>}
    {!!noDate.data?.length && <div className="notice-band mb-8" role="alert"><div><strong>{noDate.data.length} open {noDate.data.length === 1 ? 'matter has' : 'matters have'} no future scheduled date.</strong><p className="mt-1">Add the next court date or deadline so these matters do not disappear from the firm's schedule.</p><div className="flex flex-wrap gap-2 mt-2">{noDate.data.slice(0, 3).map(matter => <Button key={matter.id} size="sm" variant="outline" onClick={() => openRecord({ id: matter.id, kind: 'Matter', title: matter.title, destination: 'matters', tab: 'dates' })}>Add date · {matter.reference || matter.title}</Button>)}{noDate.data.length > 3 && <span className="text-sm">{noDate.data.length - 3} more · <Link to="/matters" className="underline">Open matters</Link></span>}</div></div></div>}
      <div className="stats-row firm-overview-stats">
        {stats.map(({ label, value, note, icon: Icon, to, warning }) => <Link className={warning ? 'stat stat-warning' : 'stat'} to={to} key={label}>
          <div className="stat-label">{label}<Icon /></div>
          <div className="stat-number">{value}</div>
          <div className="stat-comparison"><span>{note}</span></div>
        </Link>)}
      </div>
      <div className="dashboard-secondary">
        <section className="matter-section">
          <SectionHeading title="Due and upcoming" to="/tasks" />
          {dashboard.data?.tasks.length ? <div className="task-list">
            {dashboard.data.tasks.map(task => {
              const overdue = !!task.due_at && new Date(task.due_at).getTime() < Date.now();
              return <article className="task-item" key={task.id}>
                <div className="min-w-0 flex-1">
                  <h3>{task.title}</h3>
                  <p>{task.matter_reference ? `${task.matter_reference} · ` : ''}{task.matter_title || 'General firm task'} · {task.assignee_name || (task.assignee_id ? 'Assigned member' : 'Unassigned')}</p>
                  <small className={overdue ? 'text-destructive font-medium' : 'muted-copy'}>{task.due_at ? dueLabel(task.due_at) : 'No due date'}{overdue ? ' · Overdue' : ''}</small>
                </div>
                <Status value={overdue ? 'Overdue' : 'Open'} />
              </article>;
            })}
          </div> : <p className="muted-copy">No open tasks have been recorded.</p>}
          <Link className="inline-flex items-center gap-2 mt-4 text-sm" to="/tasks">Open task workspace <ArrowRight size={14}/></Link>
        </section>
        <section className="tasks-section">
          <SectionHeading title="Enquiries to follow up" to="/clients" />
          {dashboard.data?.enquiries.length ? <div className="task-list">
            {dashboard.data.enquiries.map(enquiry => <article className="task-item" key={enquiry.id}>
              <div className="min-w-0 flex-1">
                <h3>{enquiry.name}</h3>
                <p>{enquiry.practice_area || 'Practice area not specified'} · {new Date(enquiry.created_at).toLocaleDateString('en-AU')}</p>
                <small className="flex flex-wrap gap-3 mt-2 text-muted-foreground">{enquiry.email && <a className="hover:underline" href={`mailto:${enquiry.email}`}>{enquiry.email}</a>}{enquiry.phone && <a className="hover:underline" href={`tel:${enquiry.phone.replace(/[^+\d]/g, '')}`}>{enquiry.phone}</a>}</small>
              </div>
              <Status value={enquiry.status.replaceAll('_', ' ')} />
            </article>)}
          </div> : <p className="muted-copy">No enquiries are currently awaiting follow-up.</p>}
          <Link className="inline-flex items-center gap-2 mt-4 text-sm" to="/clients">Open clients & CRM <ArrowRight size={14}/></Link>
        </section>
        {!!dashboard.data?.mattersWithoutNextAction?.length && <section className="matter-section">
          <SectionHeading title="Matters with no open task" to="/matters" />
          <div className="task-list">
            {dashboard.data.mattersWithoutNextAction.map(matter => <article className="task-item" key={matter.id}>
              <div className="min-w-0 flex-1">
                <h3>{matter.title}</h3>
                <p>{matter.reference ? `${matter.reference} · ` : ''}{matter.client_name || 'No client linked'}</p>
              </div>
              <Status value={matter.status.replaceAll('_', ' ').replace(/^\w/, letter => letter.toUpperCase())} />
            </article>)}
          </div>
          {counts && counts.mattersWithoutNextAction > dashboard.data.mattersWithoutNextAction.length && <p className="muted-copy mt-2">Showing {dashboard.data.mattersWithoutNextAction.length} of {counts.mattersWithoutNextAction}, oldest first.</p>}
        </section>}
      </div>

    </>}
    {role === 'owner' && <LiveRecords kind="audit_events" title="Audit events" />}
  </>;
}
